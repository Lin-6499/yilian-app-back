const express = require('express');
const router = express.Router();
const pool = require('../config/db');

(async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS announcements (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(200) NOT NULL,
        content TEXT NOT NULL,
        status ENUM('draft','published') NOT NULL DEFAULT 'published',
        is_pinned TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } catch (e) {
    console.error(e);
  }
})();

router.get('/', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 10, 50);
    const [rows] = await pool.query(
      `
        SELECT id, title, content, is_pinned, created_at, updated_at
        FROM announcements
        WHERE status = 'published'
        ORDER BY is_pinned DESC, updated_at DESC
        LIMIT ?
      `,
      [limit]
    );
    res.json({ data: rows });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: '服务器错误' });
  }
});

module.exports = router;

