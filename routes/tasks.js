const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const jwt = require('jsonwebtoken');
const { createNotification } = require('../services/notificationService');
const { getJwtSecret } = require('../../../shared/jwt-secret');

// Ensure dispute table exists (shared with admin backend)
(async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS task_disputes (
                id INT AUTO_INCREMENT PRIMARY KEY,
                task_id INT NOT NULL,
                reporter_id INT NULL,
                reason VARCHAR(100) NOT NULL,
                description TEXT NULL,
                evidence_url VARCHAR(255) NULL,
                status ENUM('pending','resolved','rejected') NOT NULL DEFAULT 'pending',
                resolution TEXT NULL,
                admin_id INT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                CONSTRAINT fk_task_disputes_task_id FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
                CONSTRAINT fk_task_disputes_reporter_id FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL,
                CONSTRAINT fk_task_disputes_admin_id FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `);
    } catch (e) {
        console.error('Failed to ensure task_disputes table:', e);
    }
})();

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

// Create a new task (POST /api/tasks)
router.post('/', authenticateToken, async (req, res) => {
    const { title, description, category, points_reward, location, scheduled_time, beneficiary_id } = req.body;
    const publisher_id = req.user.user.id;
    let payer_id = publisher_id;

    if (!title || !category || !points_reward || !location || !scheduled_time) {
        return res.status(400).json({ message: '请填写所有必填字段' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 0. Handle beneficiary (Proxy publish)
        if (beneficiary_id) {
            // Verify binding
            const [bindings] = await connection.query(
                'SELECT * FROM family_elderly_bindings WHERE family_id = ? AND elderly_id = ? AND status = "approved"',
                [publisher_id, beneficiary_id]
            );
            if (bindings.length === 0) {
                await connection.rollback();
                return res.status(403).json({ message: '无权为该用户发布任务' });
            }
            payer_id = beneficiary_id;
        }

        // 1. Check user points (Payer)
        const [users] = await connection.query('SELECT points FROM users WHERE id = ?', [payer_id]);
        if (users.length === 0) {
            throw new Error('用户不存在');
        }
        const userPoints = users[0].points;

        if (userPoints < points_reward) {
            await connection.rollback();
            return res.status(400).json({ message: '积分不足，无法发布任务' });
        }

        // 2. Deduct points
        await connection.query('UPDATE users SET points = points - ? WHERE id = ?', [points_reward, payer_id]);

        // 3. Create task (Generate 6-digit completion code)
        const completion_code = Math.floor(100000 + Math.random() * 900000).toString();
        const [result] = await connection.query(
            'INSERT INTO tasks (publisher_id, title, description, category, points_reward, location, scheduled_time, completion_code, beneficiary_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [publisher_id, title, description, category, points_reward, location, scheduled_time, completion_code, beneficiary_id || null]
        );

        // 4. Log transaction
        await connection.query(
            'INSERT INTO points_log (user_id, amount, type, description, related_id) VALUES (?, ?, ?, ?, ?)',
            [payer_id, -points_reward, 'task_payment', `发布任务: ${title}`, result.insertId]
        );

        await connection.commit();
        res.status(201).json({ message: '任务发布成功', taskId: result.insertId, completion_code }); // Return code for display if needed

    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(500).json({ message: error.message || '服务器错误' });
    } finally {
        connection.release();
    }
});

// Get all tasks (GET /api/tasks)
router.get('/', async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT t.*, u.username as publisher_name, u.avatar as publisher_avatar 
            FROM tasks t 
            JOIN users u ON t.publisher_id = u.id 
            WHERE t.status = 'pending' 
            ORDER BY t.created_at DESC
        `);
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Get my tasks (GET /api/tasks/my)
router.get('/my', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;
    const type = req.query.type || 'published'; // 'published' or 'accepted'

    try {
        let sql = '';
        if (type === 'published') {
            // Auto-withdraw expired pending tasks and refund points
            const connection = await pool.getConnection();
            try {
                await connection.beginTransaction();

                const [expiredTasks] = await connection.query(
                    `
                        SELECT id, title, points_reward, beneficiary_id, publisher_id
                        FROM tasks
                        WHERE publisher_id = ?
                          AND status = 'pending'
                          AND scheduled_time <= NOW()
                        FOR UPDATE
                    `,
                    [userId]
                );

                for (const t of expiredTasks) {
                    const payerId = t.beneficiary_id || t.publisher_id;
                    await connection.query('UPDATE tasks SET status = ? WHERE id = ?', ['cancelled', t.id]);
                    await connection.query('UPDATE users SET points = points + ? WHERE id = ?', [t.points_reward, payerId]);
                    await connection.query(
                        'INSERT INTO points_log (user_id, amount, type, description, related_id) VALUES (?, ?, ?, ?, ?)',
                        [payerId, t.points_reward, 'system_grant', `任务超时撤回返还积分: ${t.title}`, t.id]
                    );

                    await createNotification(
                        connection,
                        t.publisher_id,
                        '任务已撤回',
                        `您的任务"${t.title}"超时未被接单，已自动撤回并返还${t.points_reward}积分。`
                    );

                    if (t.beneficiary_id && t.beneficiary_id !== t.publisher_id) {
                        await createNotification(
                            connection,
                            t.beneficiary_id,
                            '任务已撤回',
                            `任务"${t.title}"超时未被接单，已自动撤回并返还${t.points_reward}积分。`
                        );
                    }
                }

                await connection.commit();
            } catch (error) {
                await connection.rollback();
                console.error(error);
            } finally {
                connection.release();
            }

            sql = `
                SELECT * FROM tasks 
                WHERE publisher_id = ? 
                ORDER BY created_at DESC
            `;
        } else if (type === 'accepted') {
            sql = `
                SELECT t.*, u.username as publisher_name, u.avatar as publisher_avatar 
                FROM tasks t 
                JOIN users u ON t.publisher_id = u.id 
                WHERE t.volunteer_id = ? 
                ORDER BY t.updated_at DESC
            `;
        }

        const [rows] = await pool.query(sql, [userId]);
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Cancel a published pending task (POST /api/tasks/:id/cancel)
router.post('/:id/cancel', authenticateToken, async (req, res) => {
    const taskId = req.params.id;
    const userId = req.user.user.id;

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [tasks] = await connection.query('SELECT * FROM tasks WHERE id = ? FOR UPDATE', [taskId]);
        if (tasks.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '任务不存在' });
        }

        const task = tasks[0];
        if (task.publisher_id !== userId) {
            await connection.rollback();
            return res.status(403).json({ message: '无权取消该任务' });
        }

        if (task.status !== 'pending') {
            await connection.rollback();
            return res.status(400).json({ message: '当前任务状态不可取消' });
        }

        const payerId = task.beneficiary_id || task.publisher_id;

        await connection.query('UPDATE tasks SET status = ? WHERE id = ?', ['cancelled', taskId]);
        await connection.query('UPDATE users SET points = points + ? WHERE id = ?', [task.points_reward, payerId]);
        await connection.query(
            'INSERT INTO points_log (user_id, amount, type, description, related_id) VALUES (?, ?, ?, ?, ?)',
            [payerId, task.points_reward, 'system_grant', `取消任务返还积分: ${task.title}`, taskId]
        );

        await createNotification(
            connection,
            task.publisher_id,
            '任务已取消',
            `您已取消任务"${task.title}"，返还${task.points_reward}积分。`
        );

        if (task.beneficiary_id && task.beneficiary_id !== task.publisher_id) {
            await createNotification(
                connection,
                task.beneficiary_id,
                '任务已取消',
                `任务"${task.title}"已取消，返还${task.points_reward}积分。`
            );
        }

        await connection.commit();
        res.json({ message: '任务已取消，积分已返还' });
    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    } finally {
        connection.release();
    }
});

// Report a dispute for a completed published task (POST /api/tasks/:id/dispute)
router.post('/:id/dispute', authenticateToken, async (req, res) => {
    const taskId = req.params.id;
    const userId = req.user.user.id;
    const { reason } = req.body || {};

    if (!reason) {
        return res.status(400).json({ message: '请填写纠纷原因' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [tasks] = await connection.query('SELECT * FROM tasks WHERE id = ? FOR UPDATE', [taskId]);
        if (tasks.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '任务不存在' });
        }

        const task = tasks[0];
        if (task.publisher_id !== userId) {
            await connection.rollback();
            return res.status(403).json({ message: '无权发起纠纷' });
        }

        if (task.status !== 'completed') {
            await connection.rollback();
            return res.status(400).json({ message: '仅已完成任务可发起纠纷' });
        }

        const [exists] = await connection.query(
            'SELECT id FROM task_disputes WHERE task_id = ? AND status = ?',
            [taskId, 'pending']
        );
        if (exists.length > 0) {
            await connection.rollback();
            return res.status(400).json({ message: '该任务已有待处理纠纷' });
        }

        await connection.query(
            'INSERT INTO task_disputes (task_id, reporter_id, reason, description) VALUES (?, ?, ?, ?)',
            [taskId, userId, reason, null]
        );

        await connection.commit();
        res.status(201).json({ message: '已提交纠纷，等待管理员处理' });
    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    } finally {
        connection.release();
    }
});

// Accept a task (POST /api/tasks/:id/accept)
router.post('/:id/accept', authenticateToken, async (req, res) => {
    const taskId = req.params.id;
    const volunteerId = req.user.user.id;
    const userRole = req.user.user.role;

    // Check if user is a volunteer
    if (userRole !== 'volunteer') {
        return res.status(403).json({ message: '只有志愿者才能接单' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 1. Check task status
        const [tasks] = await connection.query('SELECT * FROM tasks WHERE id = ? FOR UPDATE', [taskId]);
        if (tasks.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '任务不存在' });
        }
        const task = tasks[0];

        if (task.status !== 'pending') {
            await connection.rollback();
            return res.status(400).json({ message: '任务已被接单或取消' });
        }

        if (task.publisher_id === volunteerId) {
            await connection.rollback();
            return res.status(400).json({ message: '不能接自己发布的任务' });
        }

        // 2. Update task status
        await connection.query(
            'UPDATE tasks SET status = ?, volunteer_id = ? WHERE id = ?',
            ['assigned', volunteerId, taskId]
        );

        // 3. Create notification for publisher
        await createNotification(
            connection, 
            task.publisher_id, 
            '任务被接单', 
            `您的任务"${task.title}"已被志愿者接单，请耐心等待服务。`
        );
        
        // 4. Create notification for volunteer
        await createNotification(
            connection, 
            volunteerId, 
            '接单成功', 
            `您已成功接单"${task.title}"，请准时前往服务地点。`
        );

        await connection.commit();
        res.json({ message: '接单成功' });

    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    } finally {
        connection.release();
    }
});

// Complete a task (POST /api/tasks/:id/complete)
router.post('/:id/complete', authenticateToken, async (req, res) => {
    const taskId = req.params.id;
    const volunteerId = req.user.user.id;
    const { completion_code } = req.body;

    if (!completion_code) {
        return res.status(400).json({ message: '请输入完成验证码' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 1. Check task status and verification code
        const [tasks] = await connection.query('SELECT * FROM tasks WHERE id = ? FOR UPDATE', [taskId]);
        if (tasks.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '任务不存在' });
        }
        const task = tasks[0];

        if (task.status !== 'assigned') {
            await connection.rollback();
            return res.status(400).json({ message: '任务状态不正确' });
        }

        if (task.volunteer_id !== volunteerId) {
            await connection.rollback();
            return res.status(403).json({ message: '您不是该任务的接单人' });
        }

        if (task.completion_code !== completion_code) {
            await connection.rollback();
            return res.status(400).json({ message: '验证码错误' });
        }

        // 2. Update task status
        await connection.query(
            'UPDATE tasks SET status = ? WHERE id = ?',
            ['completed', taskId]
        );

        // 3. Reward points to volunteer
        await connection.query('UPDATE users SET points = points + ? WHERE id = ?', [task.points_reward, volunteerId]);

        // 4. Log transaction
        await connection.query(
            'INSERT INTO points_log (user_id, amount, type, description, related_id) VALUES (?, ?, ?, ?, ?)',
            [volunteerId, task.points_reward, 'task_reward', `完成任务: ${task.title}`, taskId]
        );

        // 5. Create notifications
        // For publisher
        await createNotification(
            connection,
            task.publisher_id,
            '任务已完成',
            `您的任务"${task.title}"已完成，悬赏积分${task.points_reward}已扣除。`
        );

        // For volunteer
        await createNotification(
            connection,
            volunteerId,
            '积分到账',
            `您完成了任务"${task.title}"，获得${task.points_reward}积分奖励。`
        );

        await connection.commit();
        res.json({ message: '任务完成，积分已到账' });

    } catch (error) {
        await connection.rollback();
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    } finally {
        connection.release();
    }
});

module.exports = router;
