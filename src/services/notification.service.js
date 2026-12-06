const pool = require('../config/db');

const NOTIFICATION_CATEGORIES = {
  activity: ['pengajuan_aktivitas', 'review_aktivitas'],
  discrepancy: ['validasi_selisih_stok'],
  schedule: ['pengingat_pemeriksaan'],
  stock: ['stok_rendah'],
};

const getNotifications = async (
  userId,
  {
    page = 1,
    limit = 10,
    category = 'all',
    is_read,
    date_from,
    search = '',
  } = {}
) => {
  const currentPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const pageLimit = Math.min(
    100,
    Math.max(1, Number.parseInt(limit, 10) || 10)
  );
  const offset = (currentPage - 1) * pageLimit;

  const conditions = ['user_id = $1'];
  const values = [userId];

  if (category !== 'all' && NOTIFICATION_CATEGORIES[category]) {
    values.push(NOTIFICATION_CATEGORIES[category]);
    conditions.push(`type = ANY($${values.length}::varchar[])`);
  }

  if (is_read !== undefined) {
    values.push(is_read);
    conditions.push(`is_read = $${values.length}`);
  }

  if (date_from) {
    values.push(date_from);
    conditions.push(`created_at >= $${values.length}::date`);
  }

  if (search && search.trim()) {
    values.push(`%${search.trim()}%`);
    conditions.push(`message ILIKE $${values.length}`);
  }

  const whereClause = conditions.join(' AND ');

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total
     FROM notifications
     WHERE ${whereClause}`,
    values
  );

  const total = countResult.rows[0].total;

  const dataResult = await pool.query(
    `SELECT id, user_id, type, message, ref_id, is_read, created_at
     FROM notifications
     WHERE ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${values.length + 1}
     OFFSET $${values.length + 2}`,
    [...values, pageLimit, offset]
  );

  return {
    data: dataResult.rows,
    meta: {
      page: currentPage,
      limit: pageLimit,
      total,
      totalPages: Math.ceil(total / pageLimit),
    },
  };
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

const markAllNotificationsAsRead = async (userId) => {
  const result = await pool.query(
    `UPDATE notifications
     SET is_read = TRUE
     WHERE user_id = $1 AND is_read = FALSE
     RETURNING id`,
    [userId]
  );

  return {
    updated: result.rowCount,
  };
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
  markAllNotificationsAsRead,
  createNotification,
};
