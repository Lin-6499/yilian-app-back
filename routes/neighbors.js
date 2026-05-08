const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { createNotification } = require('../services/notificationService');
const { getJwtSecret } = require('../../../shared/jwt-secret');

const router = express.Router();

function parseJsonArray(value) {
  if (value === null || value === undefined || value === '') {
    return [];
  }

  if (Array.isArray(value)) {
    return value;
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return String(value)
      .split(/[\n,，]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
}

function normalizeArrayInput(value, maxLength) {
  const list = Array.isArray(value)
    ? value
    : String(value || '')
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean);

  return list.slice(0, maxLength);
}

function normalizeTagList(value, maxLength) {
  const rawList = Array.isArray(value) ? value : parseJsonArray(value);
  const tags = [];
  const seen = new Set();

  for (const item of rawList) {
    const tag = String(item || '')
      .replace(/^#+/, '')
      .trim()
      .replace(/\s+/g, ' ');

    if (!tag || seen.has(tag)) {
      continue;
    }

    seen.add(tag);
    tags.push(tag);

    if (tags.length >= maxLength) {
      break;
    }
  }

  return tags;
}

function buildNotificationSnippet(value, maxLength) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return '';
  }

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength)}...`;
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: '请先登录' });
  }

  let jwtSecret;
  try {
    jwtSecret = getJwtSecret();
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: '服务器配置错误' });
  }

  jwt.verify(token, jwtSecret, (err, user) => {
    if (err) {
      return res.status(403).json({ message: '登录已过期' });
    }

    req.user = user;
    next();
  });
}

function setOptionalUser(req) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return null;
  }

  try {
    const jwtSecret = getJwtSecret();
    return jwt.verify(token, jwtSecret);
  } catch (_) {
    return null;
  }
}

router.get('/posts', async (req, res) => {
  try {
    const page = parseInt(req.query.page, 10) || 1;
    const limit = Math.min(parseInt(req.query.limit, 10) || 10, 30);
    const offset = (page - 1) * limit;
    const communityId = req.query.community_id ? Number(req.query.community_id) : null;
    const building = String(req.query.building || '').trim();
    const pinnedOnly = req.query.pinned === '1' || req.query.pinned === 'true';
    const currentUser = setOptionalUser(req);
    const currentUserId = currentUser?.user?.id || null;

    let whereClause = 'WHERE p.status = "published"';
    const whereParams = [];

    if (communityId) {
      whereClause += ' AND p.community_id = ?';
      whereParams.push(communityId);
    }

    if (building) {
      whereClause += ' AND p.building = ?';
      whereParams.push(building);
    }

    if (pinnedOnly) {
      whereClause += ' AND p.is_pinned = 1';
    }

    const [rows] = await pool.query(
      `
        SELECT
          p.id,
          p.author_id,
          p.community_id,
          p.building,
          p.content,
          p.image_urls,
          p.tags,
          p.is_pinned,
          p.like_count,
          p.comment_count,
          p.report_count,
          p.created_at,
          u.username,
          u.real_name,
          u.avatar,
          EXISTS(
            SELECT 1
            FROM neighbor_interactions i
            WHERE i.post_id = p.id
              AND i.type = 'like'
              AND i.status = 'active'
              AND i.user_id = ?
          ) AS liked_by_me
        FROM neighbor_posts p
        JOIN users u ON u.id = p.author_id
        ${whereClause}
        ORDER BY p.created_at DESC
        LIMIT ? OFFSET ?
      `,
      [currentUserId || 0, ...whereParams, limit, offset]
    );

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM neighbor_posts p ${whereClause}`,
      whereParams
    );

    const data = rows.map((row) => ({
      ...row,
      image_urls: parseJsonArray(row.image_urls),
      tags: normalizeTagList(row.tags, 3),
      liked_by_me: Boolean(row.liked_by_me)
    }));

    res.json({
      data,
      page,
      total: countRows[0].total,
      totalPages: Math.ceil(countRows[0].total / limit)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: '获取邻里分享失败' });
  }
});

router.post('/posts', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.user.id;
    const userRole = req.user.user.role;

    if (userRole === 'family') {
      return res.status(403).json({ message: '当前角色不可发布帖子' });
    }

    const content = String(req.body.content || '').trim();
    const imageUrls = normalizeArrayInput(req.body.image_urls, 9);
    const tags = normalizeTagList(req.body.tags, 3);
    const communityId = req.body.community_id ? Number(req.body.community_id) : null;
    const building = String(req.body.building || '').trim() || null;

    if (!content) {
      return res.status(400).json({ message: '帖子内容不能为空' });
    }

    const [result] = await pool.query(
      `
        INSERT INTO neighbor_posts
        (author_id, community_id, building, content, image_urls, tags, status, is_pinned)
        VALUES (?, ?, ?, ?, ?, ?, 'published', 0)
      `,
      [
        userId,
        Number.isFinite(communityId) ? communityId : null,
        building,
        content,
        JSON.stringify(imageUrls),
        JSON.stringify(tags)
      ]
    );

    res.status(201).json({ message: '发布成功', post_id: result.insertId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: '发布失败' });
  }
});

router.get('/posts/:id', async (req, res) => {
  try {
    const postId = Number(req.params.id);
    const currentUser = setOptionalUser(req);
    const currentUserId = currentUser?.user?.id || null;

    const [rows] = await pool.query(
      `
        SELECT
          p.id,
          p.author_id,
          p.community_id,
          p.building,
          p.content,
          p.image_urls,
          p.tags,
          p.is_pinned,
          p.like_count,
          p.comment_count,
          p.report_count,
          p.created_at,
          u.username,
          u.real_name,
          u.avatar,
          EXISTS(
            SELECT 1
            FROM neighbor_interactions i
            WHERE i.post_id = p.id
              AND i.type = 'like'
              AND i.status = 'active'
              AND i.user_id = ?
          ) AS liked_by_me
        FROM neighbor_posts p
        JOIN users u ON u.id = p.author_id
        WHERE p.id = ? AND p.status IN ('published', 'hidden')
      `,
      [currentUserId || 0, postId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: '帖子不存在' });
    }

    const post = rows[0];
    res.json({
      data: {
        ...post,
        image_urls: parseJsonArray(post.image_urls),
        tags: normalizeTagList(post.tags, 3),
        liked_by_me: Boolean(post.liked_by_me)
      }
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: '获取详情失败' });
  }
});

router.post('/posts/:id/like', authenticateToken, async (req, res) => {
  const postId = Number(req.params.id);
  const userId = req.user.user.id;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [posts] = await connection.query(
      'SELECT id FROM neighbor_posts WHERE id = ? AND status = "published" FOR UPDATE',
      [postId]
    );

    if (posts.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: '帖子不存在' });
    }

    const [likes] = await connection.query(
      `
        SELECT id
        FROM neighbor_interactions
        WHERE post_id = ?
          AND user_id = ?
          AND type = 'like'
          AND status = 'active'
        LIMIT 1
      `,
      [postId, userId]
    );

    let liked = false;
    if (likes.length > 0) {
      await connection.query(
        `
          UPDATE neighbor_interactions
          SET status = 'deleted'
          WHERE id = ?
        `,
        [likes[0].id]
      );
      await connection.query(
        'UPDATE neighbor_posts SET like_count = IF(like_count > 0, like_count - 1, 0) WHERE id = ?',
        [postId]
      );
      liked = false;
    } else {
      await connection.query(
        `
          INSERT INTO neighbor_interactions (post_id, user_id, type, status)
          VALUES (?, ?, 'like', 'active')
        `,
        [postId, userId]
      );
      await connection.query(
        'UPDATE neighbor_posts SET like_count = like_count + 1 WHERE id = ?',
        [postId]
      );
      liked = true;
    }

    const [[post]] = await connection.query(
      'SELECT like_count FROM neighbor_posts WHERE id = ?',
      [postId]
    );

    await connection.commit();
    res.json({ message: liked ? '已点赞' : '已取消点赞', liked, like_count: post.like_count });
  } catch (error) {
    await connection.rollback();
    console.error(error);
    res.status(500).json({ message: '操作失败' });
  } finally {
    connection.release();
  }
});

router.get('/posts/:id/comments', async (req, res) => {
  try {
    const postId = Number(req.params.id);
    const page = parseInt(req.query.page, 10) || 1;
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    const offset = (page - 1) * limit;

    const [rows] = await pool.query(
      `
        SELECT
          i.id,
          i.post_id,
          i.user_id,
          i.content,
          i.parent_id,
          i.created_at,
          u.username,
          u.real_name,
          u.avatar
        FROM neighbor_interactions i
        JOIN users u ON u.id = i.user_id
        WHERE i.post_id = ?
          AND i.type = 'comment'
          AND i.status = 'active'
        ORDER BY i.created_at ASC
        LIMIT ? OFFSET ?
      `,
      [postId, limit, offset]
    );

    const [[countRow]] = await pool.query(
      `
        SELECT COUNT(*) AS total
        FROM neighbor_interactions
        WHERE post_id = ?
          AND type = 'comment'
          AND status = 'active'
      `,
      [postId]
    );

    res.json({
      data: rows,
      page,
      total: countRow.total,
      totalPages: Math.ceil(countRow.total / limit)
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: '获取评论失败' });
  }
});

router.post('/posts/:id/comments', authenticateToken, async (req, res) => {
  const postId = Number(req.params.id);
  const userId = req.user.user.id;
  const content = String(req.body.content || '').trim();
  const parentId = req.body.parent_id ? Number(req.body.parent_id) : null;

  if (!content) {
    return res.status(400).json({ message: '评论内容不能为空' });
  }

  if (content.length > 500) {
    return res.status(400).json({ message: '评论内容不能超过500字' });
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [posts] = await connection.query(
      'SELECT id, author_id FROM neighbor_posts WHERE id = ? AND status = "published" FOR UPDATE',
      [postId]
    );

    if (posts.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: '帖子不存在' });
    }

    const [result] = await connection.query(
      `
        INSERT INTO neighbor_interactions (post_id, user_id, type, content, parent_id, status)
        VALUES (?, ?, 'comment', ?, ?, 'active')
      `,
      [postId, userId, content, Number.isFinite(parentId) ? parentId : null]
    );

    await connection.query(
      'UPDATE neighbor_posts SET comment_count = comment_count + 1 WHERE id = ?',
      [postId]
    );

    if (posts[0].author_id !== userId) {
      const [[commenter]] = await connection.query(
        'SELECT username, real_name FROM users WHERE id = ?',
        [userId]
      );

      const commenterName = commenter?.real_name || commenter?.username || '用户';
      const snippet = buildNotificationSnippet(content, 40);
      const notificationContent = snippet
        ? `${commenterName} 评论了你的帖子：${snippet}`
        : `${commenterName} 评论了你的帖子`;

      await createNotification(
        connection,
        posts[0].author_id,
        '邻里分享收到评论',
        notificationContent,
        true
      );
    }

    const [[countRow]] = await connection.query(
      'SELECT comment_count FROM neighbor_posts WHERE id = ?',
      [postId]
    );

    await connection.commit();
    res.status(201).json({ message: '评论成功', comment_id: result.insertId, comment_count: countRow.comment_count });
  } catch (error) {
    await connection.rollback();
    console.error(error);
    res.status(500).json({ message: '评论失败' });
  } finally {
    connection.release();
  }
});

module.exports = router;