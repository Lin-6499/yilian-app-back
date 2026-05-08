const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { getJwtSecret } = require('../../../shared/jwt-secret');
const { ensureSmsCodesTable } = require('../services/smsSchema');
const {
    isValidPhone,
    createSmsChallengeToken,
    verifySmsChallengeToken,
    createVerifiedSmsToken,
    verifyVerifiedSmsToken,
    hashSmsCode
} = require('../utils/sms-ticket');
const { sendVerifyCode, checkVerifyCode } = require('../services/smsService');

const SMS_PURPOSES = new Set(['login', 'register']);
const SMS_RATE_LIMIT_PER_MINUTE = parseInt(process.env.SMS_RATE_LIMIT_PER_MINUTE || '1', 10);
const SMS_RATE_LIMIT_PER_HOUR = parseInt(process.env.SMS_RATE_LIMIT_PER_HOUR || '5', 10);
const SMS_CODE_TTL_SECONDS = parseInt(process.env.SMS_CODE_TTL_SECONDS || '300', 10);
const SMS_VERIFY_ATTEMPTS_LIMIT = parseInt(process.env.SMS_VERIFY_ATTEMPTS_LIMIT || '5', 10);

function createUserToken(user) {
    return jwt.sign(
        {
            user: {
                id: user.id,
                role: user.role,
                username: user.username
            }
        },
        getJwtSecret(),
        { expiresIn: '7d' }
    );
}

function buildUserResponse(user) {
    return {
        id: user.id,
        username: user.username,
        phone: user.phone,
        role: user.role,
        avatar: user.avatar,
        points: user.points,
        real_name: user.real_name,
        emergency_contact: user.emergency_contact,
        emergency_phone: user.emergency_phone
    };
}

async function verifySmsTokenOrThrow({ phone, smsToken, purpose }) {
    if (!smsToken) {
        throw new Error('请先完成手机号验证码校验');
    }

    const payload = verifyVerifiedSmsToken(smsToken, { phone, purpose });
    const [result] = await pool.query(
        'UPDATE sms_codes SET verified_token_used = 1 WHERE id = ? AND verified_token_jti = ? AND verified_token_used = 0',
        [payload.smsCodeId, payload.jti]
    );

    if (result.affectedRows === 0) {
        throw new Error('短信票据已失效，请重新获取');
    }
}

function normalizePurpose(purpose) {
    const normalizedPurpose = String(purpose || '').trim();

    if (!SMS_PURPOSES.has(normalizedPurpose)) {
        throw new Error('用途参数不合法');
    }

    return normalizedPurpose;
}

async function assertSmsSendRateLimit({ phone, purpose }) {
    await ensureSmsCodesTable();

    const [minuteRows] = await pool.query(
        'SELECT COUNT(*) AS total FROM sms_codes WHERE phone = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 MINUTE)',
        [phone]
    );
    const minuteTotal = Number(minuteRows?.[0]?.total || 0);

    if (minuteTotal >= SMS_RATE_LIMIT_PER_MINUTE) {
        throw new Error('短信发送过于频繁，请稍后再试');
    }

    const [hourRows] = await pool.query(
        'SELECT COUNT(*) AS total FROM sms_codes WHERE phone = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)',
        [phone]
    );
    const hourTotal = Number(hourRows?.[0]?.total || 0);

    if (hourTotal >= SMS_RATE_LIMIT_PER_HOUR) {
        throw new Error('验证码发送次数已超限，请稍后再试');
    }
}

async function withSmsSendLock({ phone, purpose }, handler) {
    const lockKey = `sms_send:${phone}`;
    const [lockRows] = await pool.query('SELECT GET_LOCK(?, 5) AS lockResult', [lockKey]);
    const lockResult = Number(lockRows?.[0]?.lockResult || 0);

    if (lockResult !== 1) {
        throw new Error('系统繁忙，请稍后再试');
    }

    try {
        return await handler();
    } finally {
        await pool.query('SELECT RELEASE_LOCK(?)', [lockKey]).catch(() => {});
    }
}

async function createSmsCodeRecord({ phone, purpose, ip, sendResp }) {
    await ensureSmsCodesTable();

    // The actual code verification is delegated to Aliyun CheckSmsVerifyCode API.
    // We keep a non-sensitive hash placeholder for schema compatibility.
    const codeHash = hashSmsCode({ phone, purpose, code: `provider:${Date.now()}` });
    const [result] = await pool.query(
        `INSERT INTO sms_codes (phone, purpose, code_hash, ip, send_resp, expires_at)
         VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
        [phone, purpose, codeHash, ip || null, JSON.stringify(sendResp || null), SMS_CODE_TTL_SECONDS]
    );

    return result.insertId;
}

router.post('/sms/send', async (req, res) => {
    const { phone, purpose: rawPurpose } = req.body;

    if (!phone || !rawPurpose) {
        return res.status(400).json({ message: '请填写手机号和用途' });
    }

    if (!isValidPhone(phone)) {
        return res.status(400).json({ message: '手机号格式错误' });
    }

    let purpose;

    try {
        await ensureSmsCodesTable();
        purpose = normalizePurpose(rawPurpose);
        const { challengeToken } = await withSmsSendLock({ phone, purpose }, async () => {
            await assertSmsSendRateLimit({ phone, purpose });

            const sendResult = await sendVerifyCode({ phone, purpose });

            const smsCodeId = await createSmsCodeRecord({
                phone,
                purpose,
                ip: req.ip,
                sendResp: sendResult.audit
            });

            return {
                challengeToken: createSmsChallengeToken({
                    smsCodeId,
                    phone,
                    purpose
                })
            };
        });

        res.json({
            message: '验证码已发送',
            challengeToken,
            expiresIn: SMS_CODE_TTL_SECONDS
        });
    } catch (error) {
        if (/格式|用途|频繁|超限/.test(error.message || '')) {
            return res.status(400).json({ message: error.message });
        }

        console.error('[sms/send]', error);
        res.status(500).json({ message: '短信发送失败，请稍后重试' });
    }
});

router.post('/sms/verify', async (req, res) => {
    const { phone, code, purpose: rawPurpose, challengeToken } = req.body;

    if (!phone || !code || !rawPurpose || !challengeToken) {
        return res.status(400).json({ message: '请填写手机号、验证码、用途和校验票据' });
    }

    if (!isValidPhone(phone)) {
        return res.status(400).json({ message: '手机号格式错误' });
    }

    let purpose;
    let challengePayload;
    let connection;

    try {
        await ensureSmsCodesTable();
        purpose = normalizePurpose(rawPurpose);
        challengePayload = verifySmsChallengeToken(challengeToken, { phone, purpose });

        connection = await pool.getConnection();
        await connection.beginTransaction();

        const [rows] = await connection.query(
            'SELECT id, phone, purpose, code_hash, used, attempts, expires_at FROM sms_codes WHERE id = ? FOR UPDATE',
            [challengePayload.smsCodeId]
        );

        if (rows.length === 0) {
            throw new Error('验证码不存在或已失效');
        }

        const record = rows[0];

        if (record.phone !== phone || record.purpose !== purpose) {
            throw new Error('验证码票据不匹配');
        }

        if (Number(record.used) === 1) {
            throw new Error('验证码已被使用，请重新获取');
        }

        const expiredAt = new Date(record.expires_at).getTime();
        if (Number.isFinite(expiredAt) && expiredAt <= Date.now()) {
            throw new Error('验证码已过期，请重新获取');
        }

        if (Number(record.attempts || 0) >= SMS_VERIFY_ATTEMPTS_LIMIT) {
            throw new Error('验证码错误次数过多，请重新获取');
        }

        const providerResult = await checkVerifyCode({ phone, code: String(code).trim() });

        if (!providerResult.pass) {
            if (providerResult.retryable) {
                await connection.rollback();
                return res.status(502).json({ message: '短信核验服务暂不可用，请稍后重试' });
            }

            await connection.query(
                'UPDATE sms_codes SET attempts = attempts + 1 WHERE id = ?',
                [record.id]
            );
            await connection.commit();
            return res.status(400).json({ message: '验证码错误或已过期' });
        }

        const { token: smsToken, jti: verifiedTokenJti } = createVerifiedSmsToken({
            smsCodeId: record.id,
            phone,
            purpose
        });

        await connection.query(
            'UPDATE sms_codes SET used = 1, attempts = attempts + 1, verified_token_jti = ?, verified_token_used = 0 WHERE id = ?',
            [verifiedTokenJti, record.id]
        );
        await connection.commit();

        res.json({
            message: '验证码校验成功',
            smsToken
        });
    } catch (error) {
        if (connection) {
            await connection.rollback().catch(() => {});
        }

        if (/格式|用途|票据|验证码|过期|使用|超限/.test(error.message || '')) {
            return res.status(400).json({ message: error.message });
        }

        console.error('[sms/verify]', error);
        res.status(500).json({ message: '验证码校验失败，请稍后重试' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// Register
router.post('/register', async (req, res) => {
    const { username, password, role, phone, smsToken } = req.body;
    
    if (!username || !password || !role || !phone) {
        return res.status(400).json({ message: '请填写所有必填字段' });
    }

    if (!isValidPhone(phone)) {
        return res.status(400).json({ message: '手机号格式错误' });
    }

    try {
        const allowedRoles = new Set(['elderly', 'volunteer', 'family']);
        if (!allowedRoles.has(role)) {
            return res.status(400).json({ message: '角色参数不合法' });
        }

        // Check if user exists
        const [existingUsers] = await pool.query('SELECT * FROM users WHERE username = ? OR phone = ?', [username, phone]);
        if (existingUsers.length > 0) {
            return res.status(400).json({ message: '用户名或手机号已存在' });
        }

        await verifySmsTokenOrThrow({ phone, smsToken, purpose: 'register' });

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Insert user (Give 500 initial points)
        const [result] = await pool.query(
            'INSERT INTO users (username, password, role, phone, points) VALUES (?, ?, ?, ?, 500)',
            [username, hashedPassword, role, phone]
        );

        const [createdUsers] = await pool.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
        const createdUser = createdUsers[0];
        const token = createUserToken(createdUser);

        res.status(201).json({
            message: '注册成功',
            token,
            user: buildUserResponse(createdUser),
            userId: result.insertId
        });

    } catch (error) {
        if (error.message === 'JWT_SECRET is not configured') {
            return res.status(500).json({ message: '服务器配置错误' });
        }

        if (/短信|票据|手机号|用途/.test(error.message || '')) {
            return res.status(400).json({ message: error.message });
        }

        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Login
router.post('/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ message: '请输入用户名和密码' });
    }

    try {
        // Find user
        const [users] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
        if (users.length === 0) {
            return res.status(400).json({ message: '用户不存在' });
        }

        const user = users[0];

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: '密码错误' });
        }

        // Check status
        if (user.status === 'pending') {
            return res.status(403).json({ message: '账号待审核，暂不可登录' });
        }
        if (user.status === 'rejected') {
            return res.status(403).json({ message: '账号审核未通过，请联系社区管理员' });
        }

        const token = createUserToken(user);

        res.json({
            token,
            user: buildUserResponse(user)
        });

    } catch (error) {
        if (error.message === 'JWT_SECRET is not configured') {
            return res.status(500).json({ message: '服务器配置错误' });
        }

        if (/短信|票据|手机号|用途/.test(error.message || '')) {
            return res.status(400).json({ message: error.message });
        }

        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

router.post('/login/phone', async (req, res) => {
    const { phone, smsToken } = req.body;

    if (!phone || !smsToken) {
        return res.status(400).json({ message: '请填写手机号并完成验证码校验' });
    }

    if (!isValidPhone(phone)) {
        return res.status(400).json({ message: '手机号格式错误' });
    }

    try {
        await verifySmsTokenOrThrow({ phone, smsToken, purpose: 'login' });

        const [users] = await pool.query('SELECT * FROM users WHERE phone = ?', [phone]);
        if (users.length === 0) {
            return res.status(400).json({ message: '该手机号尚未注册' });
        }

        const user = users[0];

        if (user.status === 'pending') {
            return res.status(403).json({ message: '账号待审核，暂不可登录' });
        }
        if (user.status === 'rejected') {
            return res.status(403).json({ message: '账号审核未通过，请联系社区管理员' });
        }

        const token = createUserToken(user);

        res.json({
            token,
            user: buildUserResponse(user)
        });
    } catch (error) {
        console.error(error);

        if (/短信|票据|手机号|用途/.test(error.message || '')) {
            return res.status(400).json({ message: error.message });
        }

        res.status(500).json({ message: '手机号登录失败，请稍后重试' });
    }
});

module.exports = router;
