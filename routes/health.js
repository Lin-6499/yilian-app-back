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

// Get user health records (GET /api/health)
router.get('/', authenticateToken, async (req, res) => {
    let targetUserId = req.user.user.id;
    const requestedUserId = req.query.user_id;

    try {
        if (requestedUserId && requestedUserId != targetUserId) {
            // Check if user is family and has binding
            if (req.user.user.role === 'family') {
                const [bindings] = await pool.query(
                    'SELECT * FROM family_elderly_bindings WHERE family_id = ? AND elderly_id = ? AND status = "approved"',
                    [req.user.user.id, requestedUserId]
                );
                if (bindings.length > 0) {
                    targetUserId = requestedUserId;
                } else {
                    return res.status(403).json({ message: '无权查看该用户的健康档案' });
                }
            } else {
                return res.status(403).json({ message: '无权查看他人健康档案' });
            }
        }

        const [rows] = await pool.query(
            'SELECT * FROM health_records WHERE user_id = ? ORDER BY record_date DESC',
            [targetUserId]
        );
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Add health record (POST /api/health)
router.post('/', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;
    const { systolic, diastolic, heart_rate, blood_sugar, temperature, remark, record_date } = req.body;

    // Basic validation (at least one metric should be provided)
    if (!systolic && !diastolic && !heart_rate && !blood_sugar && !temperature) {
        return res.status(400).json({ message: '请至少填写一项健康数据' });
    }

    try {
        const [result] = await pool.query(
            'INSERT INTO health_records (user_id, systolic, diastolic, heart_rate, blood_sugar, temperature, remark, record_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [userId, systolic || null, diastolic || null, heart_rate || null, blood_sugar || null, temperature || null, remark || null, record_date || new Date()]
        );
        res.status(201).json({ message: '记录添加成功', recordId: result.insertId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

module.exports = router;
