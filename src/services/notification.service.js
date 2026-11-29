const pool = require('../config/db');

const getNotifications = async (userId) => {
  const result = await pool.query(
    `SELECT id, user_id, type, message, ref_id, is_read, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [userId]
  );

  return result.rows;
};

const markNotificationAsRead = async (notificationId, userId) => {
  const result = await pool.query(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE id = $1 AND user_id = $2
     RETURNING id, user_id, type, message, ref_id, is_read, created_at`,
    [notificationId, userId]
  );

  if (result.rows.length === 0) {
    const error = new Error('Notifikasi tidak ditemukan');
    error.statusCode = 404;
    throw error;
  }

  return result.rows[0];
};

const createNotification = async (userId, type, message, refId = null) => {
  const result = await pool.query(
    `INSERT INTO notifications (user_id, type, message, ref_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, user_id, type, message, ref_id, is_read, created_at`,
    [userId, type, message, refId]
  );

  return result.rows[0];
};

module.exports = {
  getNotifications,
  markNotificationAsRead,
  createNotification,
};
