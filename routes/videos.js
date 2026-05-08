const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { getJwtSecret } = require('../../../shared/jwt-secret');

const router = express.Router();

// Ensure video tables exist
(async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS video_courses (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(200) NOT NULL COMMENT '课程标题',
        category ENUM('yangsheng', 'xiqu', 'legal') NOT NULL COMMENT '课程分类',
        description TEXT COMMENT '课程简介',
        video_url VARCHAR(500) NOT NULL COMMENT '视频地址',
        cover_url VARCHAR(500) COMMENT '封面地址',
        tags TEXT COMMENT '标签(JSON字符串或逗号分隔)',
        status ENUM('published', 'hidden') NOT NULL DEFAULT 'published' COMMENT '状态',
        sort_order INT NOT NULL DEFAULT 0 COMMENT '排序值',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS video_favorites (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL COMMENT '用户ID',
        video_id INT NOT NULL COMMENT '课程ID',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (video_id) REFERENCES video_courses(id) ON DELETE CASCADE,
        UNIQUE KEY unique_user_video (user_id, video_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } catch (error) {
    console.error('Failed to ensure video tables:', error.message || error);
  }
})();

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.sendStatus(401);
  }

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

const normalizeTags = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed;
  } catch (_) {
    // fall through
  }

  return String(value)
    .split(/[\n,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
};

const parseCourseRow = (row) => ({
  ...row,
  tags: normalizeTags(row.tags),
  is_favorited: !!row.is_favorited
});

const buildKeywordWhere = (keyword) => {
  if (!keyword) {
    return { sql: '', params: [] };
  }

  return {
    sql: ' AND (title LIKE ? OR description LIKE ? OR tags LIKE ?)',
    params: [`%${keyword}%`, `%${keyword}%`, `%${keyword}%`]
  };
};

// GET /api/videos
router.get('/', async (req, res) => {
  const { keyword = '', category = '', page = 1, limit = 20 } = req.query;
  const offset = (Math.max(1, Number(page)) - 1) * Number(limit);
  const keywordWhere = buildKeywordWhere(keyword);
  const categoryWhere = category ? ' AND category = ?' : '';
  const params = [...keywordWhere.params];

  if (category) {
    params.push(category);
  }

  try {
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM video_courses WHERE status = 'published'${categoryWhere}${keywordWhere.sql}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT * FROM video_courses
       WHERE status = 'published'${categoryWhere}${keywordWhere.sql}
       ORDER BY sort_order DESC, created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, Number(limit), offset]
    );

    res.json({
      data: rows.map(parseCourseRow),
      total: countRows[0]?.total || 0,
      page: Number(page),
      limit: Number(limit)
    });
  } catch (error) {
    console.error('GET /api/videos error:', error.message || error);
    res.status(500).json({ message: '服务器错误' });
  }
});

// GET /api/videos/favorites/me
router.get('/favorites/me', authenticateToken, async (req, res) => {
  const { keyword = '', page = 1, limit = 50 } = req.query;
  const userId = req.user.user.id;
  const offset = (Math.max(1, Number(page)) - 1) * Number(limit);
  const keywordWhere = buildKeywordWhere(keyword);

  try {
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM video_favorites vf
       JOIN video_courses vc ON vf.video_id = vc.id
       WHERE vf.user_id = ? AND vc.status = 'published'${keywordWhere.sql}`,
      [userId, ...keywordWhere.params]
    );

    const [rows] = await pool.query(
      `SELECT vc.*, vf.created_at AS favorited_at
       FROM video_favorites vf
       JOIN video_courses vc ON vf.video_id = vc.id
       WHERE vf.user_id = ? AND vc.status = 'published'${keywordWhere.sql}
       ORDER BY vf.created_at DESC
       LIMIT ? OFFSET ?`,
      [userId, ...keywordWhere.params, Number(limit), offset]
    );

    res.json({
      data: rows.map((row) => ({ ...parseCourseRow(row), favorited_at: row.favorited_at })),
      total: countRows[0]?.total || 0,
      page: Number(page),
      limit: Number(limit)
    });
  } catch (error) {
    console.error('GET /api/videos/favorites/me error:', error.message || error);
    res.status(500).json({ message: '服务器错误' });
  }
});

// GET /api/videos/:id
router.get('/:id', async (req, res) => {
  const { id } = req.params;
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];
  let userId = null;

  if (token) {
    try {
      const jwtSecret = getJwtSecret();
      const decoded = jwt.verify(token, jwtSecret);
      userId = decoded?.user?.id || null;
    } catch (_) {
      userId = null;
    }
  }

  try {
    const [rows] = await pool.query('SELECT * FROM video_courses WHERE id = ? AND status = "published" LIMIT 1', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: '课程不存在' });
    }

    const course = parseCourseRow(rows[0]);
    let isFavorited = false;

    if (userId) {
      const [favRows] = await pool.query('SELECT id FROM video_favorites WHERE user_id = ? AND video_id = ? LIMIT 1', [userId, id]);
      isFavorited = favRows.length > 0;
    }

    res.json({ data: { ...course, is_favorited: isFavorited } });
  } catch (error) {
    console.error('GET /api/videos/:id error:', error.message || error);
    res.status(500).json({ message: '服务器错误' });
  }
});

// POST /api/videos/:id/favorite
router.post('/:id/favorite', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.user.id;

  try {
    const [rows] = await pool.query('SELECT id FROM video_courses WHERE id = ? AND status = "published" LIMIT 1', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ message: '课程不存在' });
    }

    await pool.query('INSERT IGNORE INTO video_favorites (user_id, video_id) VALUES (?, ?)', [userId, id]);
    res.json({ message: '收藏成功', favorited: true });
  } catch (error) {
    console.error('POST /api/videos/:id/favorite error:', error.message || error);
    res.status(500).json({ message: '服务器错误' });
  }
});

// DELETE /api/videos/:id/favorite
router.delete('/:id/favorite', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const userId = req.user.user.id;

  try {
    await pool.query('DELETE FROM video_favorites WHERE user_id = ? AND video_id = ?', [userId, id]);
    res.json({ message: '已取消收藏', favorited: false });
  } catch (error) {
    console.error('DELETE /api/videos/:id/favorite error:', error.message || error);
    res.status(500).json({ message: '服务器错误' });
  }
});

module.exports = router;
