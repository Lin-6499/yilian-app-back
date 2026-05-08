const pool = require('../config/db');

/**
 * Create a notification for a user
 * @param {Object} connection - Database connection (optional, for transaction)
 * @param {number} userId - User ID to receive the notification
 * @param {string} title - Notification title
 * @param {string} content - Notification content
 */
async function createNotification(connection, userId, title, content, strict = false) {
    const query = 'INSERT INTO notifications (user_id, title, content) VALUES (?, ?, ?)';
    const params = [userId, title, content];

    try {
        if (connection) {
            await connection.query(query, params);
        } else {
            await pool.query(query, params);
        }
    } catch (error) {
        console.error('Failed to create notification:', error);
        if (strict) {
            throw error;
        }
    }
}

module.exports = {
    createNotification
};
