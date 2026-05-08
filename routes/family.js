const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const jwt = require('jsonwebtoken');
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

// Bind elderly (POST /api/family/bind)
router.post('/bind', authenticateToken, async (req, res) => {
    const { phone, nickname } = req.body;
    const familyId = req.user.user.id;

    if (!phone) {
        return res.status(400).json({ message: '请输入老人手机号' });
    }

    try {
        // 1. Find elderly by phone
        const [users] = await pool.query('SELECT id, role, username FROM users WHERE phone = ?', [phone]);
        
        if (users.length === 0) {
            return res.status(404).json({ message: '未找到该用户' });
        }

        const elderly = users[0];
        if (elderly.role !== 'elderly') {
            return res.status(400).json({ message: '该用户不是长者角色' });
        }

        // 2. Check if already bound
        const [existing] = await pool.query(
            'SELECT * FROM family_elderly_bindings WHERE family_id = ? AND elderly_id = ?',
            [familyId, elderly.id]
        );

        if (existing.length > 0) {
            return res.status(400).json({ message: '已经绑定过该老人' });
        }

        // 3. Create binding
        await pool.query(
            'INSERT INTO family_elderly_bindings (family_id, elderly_id, nickname, status) VALUES (?, ?, ?, ?)',
            [familyId, elderly.id, nickname || elderly.username, 'approved']
        );

        res.status(201).json({ message: '绑定成功', elderlyId: elderly.id });

    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Get bound elderly list (GET /api/family/elderly)
router.get('/elderly', authenticateToken, async (req, res) => {
    const familyId = req.user.user.id;

    try {
        const [rows] = await pool.query(`
            SELECT u.id, u.username, u.phone, u.avatar, u.address, b.nickname, b.created_at as bound_at
            FROM users u
            JOIN family_elderly_bindings b ON u.id = b.elderly_id
            WHERE b.family_id = ? AND b.status = 'approved'
        `, [familyId]);

        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

module.exports = router;
