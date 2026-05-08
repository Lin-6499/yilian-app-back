const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const jwt = require('jsonwebtoken');
const { createNotification } = require('../services/notificationService');
const { readSosConfig, resolveSosTarget } = require('../services/sosConfigService');
const { getJwtSecret } = require('../../../shared/jwt-secret');

// Middleware to verify token
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.sendStatus(401);

    let jwtSecret;
    try {
        jwtSecret = getJwtSecret();
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: '服务器配置错误' });
    }

    jwt.verify(token, jwtSecret, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

// Get user notifications (GET /api/notifications)
router.get('/', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;
    try {
        const [rows] = await pool.query(
            'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC',
            [userId]
        );
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Get unread notification count (GET /api/notifications/unread-count)
router.get('/unread-count', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;
    try {
        const [rows] = await pool.query(
            'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = FALSE',
            [userId]
        );
        res.json({ count: rows[0].count });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Mark notification as read (PUT /api/notifications/:id/read)
router.put('/:id/read', authenticateToken, async (req, res) => {
    const notificationId = req.params.id;
    const userId = req.user.user.id;

    try {
        const [result] = await pool.query(
            'UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?',
            [notificationId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: '通知不存在或无权操作' });
        }

        res.json({ message: '已标记为已读' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Mark all notifications as read (PUT /api/notifications/read-all)
router.put('/read-all', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;

    try {
        await pool.query(
            'UPDATE notifications SET is_read = TRUE WHERE user_id = ?',
            [userId]
        );
        res.json({ message: '全部标记为已读' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Trigger SOS (POST /api/notifications/sos)
router.post('/sos', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const sosConfig = await readSosConfig({ env: process.env });

        const [currentUsers] = await connection.query(
            'SELECT id, username, real_name, emergency_contact, emergency_phone FROM users WHERE id = ?',
            [userId]
        );

        if (currentUsers.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '用户不存在' });
        }

        const currentUser = currentUsers[0];

        // 1. Find bound family members
        const [familyBindings] = await connection.query(
            'SELECT family_id,nickname FROM family_elderly_bindings WHERE elderly_id = ? AND status = "approved"',
            [userId]
        );

        const familyContacts = [];

        if (familyBindings.length > 0) {
            const familyIds = familyBindings.map((binding) => binding.family_id);
            const [familyUsers] = await connection.query(
                `SELECT id, username, real_name, phone
                 FROM users
                 WHERE id IN (?)`,
                [familyIds]
            );

            const familyUserMap = new Map(familyUsers.map((item) => [item.id, item]));

            for (const binding of familyBindings) {
                const familyUser = familyUserMap.get(binding.family_id);
                familyContacts.push({
                    user_id: binding.family_id,
                    contact_name: binding.nickname || familyUser?.real_name || familyUser?.username || '家属联系人',
                    phone: familyUser?.phone || ''
                });
            }
        }

        const dialTarget = resolveSosTarget({
            user: currentUser,
            familyContacts,
            config: sosConfig,
            env: process.env
        });

        if (familyBindings.length === 0) {
            await connection.commit();
            return res.json({
                message: 'SOS已发出，当前未找到绑定家属，已返回可用联系方式',
                dial_target: dialTarget,
                notified_count: 0
            });
        }

        // 2. Send notification to each family member
        for (const binding of familyBindings) {
            await createNotification(
                connection,
                binding.family_id,
                '紧急求助 (SOS)',
                `您的${binding.nickname || currentUser.real_name || currentUser.username}发出了紧急求助信号，请立即联系确认！`
            );
        }

        await connection.commit();
        res.json({
            message: '已通知所有绑定家属',
            dial_target: dialTarget,
            notified_count: familyBindings.length
        });

    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    } finally {
        connection.release();
    }
});

module.exports = router;
