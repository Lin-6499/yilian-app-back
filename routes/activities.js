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

// Get all activities (GET /api/activities)
router.get('/', async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT a.*, 
            (SELECT COUNT(*) FROM activity_participants ap WHERE ap.activity_id = a.id) as current_participants
            FROM activities a 
            ORDER BY a.start_time ASC
        `);
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Create an activity (POST /api/activities)
router.post('/', authenticateToken, async (req, res) => {
    const { title, description, location, start_time, end_time, max_participants, image_url } = req.body;
    const organizer = req.user.user.username; // Assuming organizer is the current user's name

    if (!title || !start_time || !end_time) {
        return res.status(400).json({ message: '请填写必填字段' });
    }

    try {
        const [result] = await pool.query(
            'INSERT INTO activities (title, description, location, start_time, end_time, organizer, max_participants, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [title, description, location, start_time, end_time, organizer, max_participants, image_url]
        );
        res.status(201).json({ message: '活动发布成功', activityId: result.insertId });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Join an activity (POST /api/activities/:id/join)
router.post('/:id/join', authenticateToken, async (req, res) => {
    const activityId = req.params.id;
    const userId = req.user.user.id;

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 1. Check activity existence and capacity
        const [activities] = await connection.query('SELECT * FROM activities WHERE id = ? FOR UPDATE', [activityId]);
        if (activities.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '活动不存在' });
        }
        const activity = activities[0];

        // Check if user already joined
        const [participants] = await connection.query('SELECT * FROM activity_participants WHERE activity_id = ? AND user_id = ?', [activityId, userId]);
        if (participants.length > 0) {
            await connection.rollback();
            return res.status(400).json({ message: '您已报名参加该活动' });
        }

        // Check capacity
        if (activity.max_participants > 0) {
            const [countResult] = await connection.query('SELECT COUNT(*) as count FROM activity_participants WHERE activity_id = ?', [activityId]);
            if (countResult[0].count >= activity.max_participants) {
                await connection.rollback();
                return res.status(400).json({ message: '活动名额已满' });
            }
        }

        // 2. Add participant
        await connection.query('INSERT INTO activity_participants (activity_id, user_id) VALUES (?, ?)', [activityId, userId]);

        await connection.commit();
        res.json({ message: '报名成功' });

    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    } finally {
        connection.release();
    }
});

// Get my activities (GET /api/activities/my)
router.get('/my', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;
    try {
        const [rows] = await pool.query(`
            SELECT a.*, ap.joined_at
            FROM activities a
            JOIN activity_participants ap ON a.id = ap.activity_id
            WHERE ap.user_id = ?
            ORDER BY a.start_time ASC
        `, [userId]);
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

module.exports = router;
