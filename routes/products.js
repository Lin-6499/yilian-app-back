const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const jwt = require('jsonwebtoken');
const { createNotification } = require('../services/notificationService');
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

// Get all products (GET /api/products)
router.get('/', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM products WHERE stock > 0 ORDER BY created_at DESC');
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

// Exchange product (POST /api/products/:id/exchange)
router.post('/:id/exchange', authenticateToken, async (req, res) => {
    const productId = req.params.id;
    const userId = req.user.user.id;

    let connection;
    try {
        connection = await pool.getConnection();
        await connection.beginTransaction();

        // 1. Check product stock and price
        const [products] = await connection.query('SELECT * FROM products WHERE id = ? FOR UPDATE', [productId]);
        if (products.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '商品不存在' });
        }
        const product = products[0];

        if (product.stock <= 0) {
            await connection.rollback();
            return res.status(400).json({ message: '商品库存不足' });
        }

        // 2. Check user points
        const [users] = await connection.query('SELECT points FROM users WHERE id = ? FOR UPDATE', [userId]);
        if (users.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: '用户不存在' });
        }
        const userPoints = users[0].points;

        if (userPoints < product.price_points) {
            await connection.rollback();
            return res.status(400).json({ message: '积分不足' });
        }

        // 3. Deduct points
        await connection.query('UPDATE users SET points = points - ? WHERE id = ?', [product.price_points, userId]);

        // 4. Update stock
        await connection.query('UPDATE products SET stock = stock - 1 WHERE id = ?', [productId]);

        // 5. Create order
        const [result] = await connection.query(
            'INSERT INTO orders (user_id, product_id, points_cost, status) VALUES (?, ?, ?, ?)',
            [userId, productId, product.price_points, 'pending']
        );

        // 6. Log transaction
        await connection.query(
            'INSERT INTO points_log (user_id, amount, type, description, related_id) VALUES (?, ?, ?, ?, ?)',
            [userId, -product.price_points, 'mall_exchange', `兑换商品: ${product.name}`, result.insertId]
        );

        // 7. Create notification
        await createNotification(
            connection,
            userId,
            '兑换成功',
            `您成功兑换了商品"${product.name}"，消耗${product.price_points}积分。`
        );

        await connection.commit();
        res.json({ message: '兑换成功', orderId: result.insertId });

    } catch (error) {
        if (connection) {
            await connection.rollback();
        }
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    } finally {
        if (connection) {
            connection.release();
        }
    }
});

// Get my exchange orders (GET /api/products/orders/my)
router.get('/orders/my', authenticateToken, async (req, res) => {
    const userId = req.user.user.id;

    try {
        const [rows] = await pool.query(
            `SELECT
                o.id,
                o.user_id,
                o.product_id,
                o.points_cost,
                o.status,
                o.created_at,
                p.name AS product_name,
                p.image_url AS product_image,
                p.category AS product_category
             FROM orders o
             LEFT JOIN products p ON o.product_id = p.id
             WHERE o.user_id = ?
             ORDER BY o.created_at DESC`,
            [userId]
        );

        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: '服务器错误' });
    }
});

module.exports = router;
