
const pool = require('../config/db');

/**
 * GET: Mengambil seluruh aktivitas Staff untuk halaman validasi SPV.
 * Status: diajukan, diterima, dan ditolak.
 */
const getPendingActivityReviews = async () => {
  const result = await pool.query(`
    SELECT
      sc.id,
      sc.user_id,
      u.name AS user_name,
      u.role AS user_role,
      sc.message,
      sc.status,
      sc.created_at,
      sc.review_note,
      sc.reviewed_at,
      reviewer.name AS reviewed_by,
      COALESCE(
        json_agg(
          json_build_object(
            'id', sci.id,
            'product_id', sci.product_id,
            'product_code', p.code,
            'product_name', p.name,
            'warehouse_id', sci.warehouse_id,
            'warehouse_code', w.code,
            'warehouse_name', w.name,
            'activity_type', sci.activity_type,
            'quantity', sci.quantity,
            'qty_before', sci.qty_before,
            'qty_after', sci.qty_after,
            'reason', sci.reason
          )
          ORDER BY sci.id
        ) FILTER (WHERE sci.id IS NOT NULL),
        '[]'::json
      ) AS items
    FROM stock_commits sc
    JOIN users u ON u.id = sc.user_id
    LEFT JOIN users reviewer ON reviewer.id = sc.reviewed_by
    LEFT JOIN stock_commit_items sci ON sci.commit_id = sc.id
    LEFT JOIN products p ON p.id = sci.product_id
    LEFT JOIN warehouses w ON w.id = sci.warehouse_id
    WHERE u.role = 'staff'
    GROUP BY sc.id, u.id, reviewer.id
    ORDER BY sc.created_at DESC
  `);

  return result.rows;
};

/**
 * PATCH: SPV menerima atau menolak aktivitas Staff.
 */
const updateActivityReview = async (
  reviewId,
  reviewerId,
  { status, review_note }
) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE stock_commits sc
       SET
         status = $1,
         reviewed_by = $2,
         reviewed_at = NOW(),
         review_note = $3
       FROM users u
       WHERE sc.id = $4
         AND sc.user_id = u.id
         AND u.role = 'staff'
         AND sc.status = 'diajukan'
       RETURNING
         sc.id,
         sc.user_id,
         sc.status,
         sc.reviewed_by,
         sc.reviewed_at,
         sc.review_note`,
      [status, reviewerId, review_note || null, reviewId]
    );

    if (result.rows.length === 0) {
      const error = new Error(
        'Aktivitas Staff tidak ditemukan atau sudah direview'
      );
      error.statusCode = 404;
      throw error;
    }

    const reviewedActivity = result.rows[0];

    const message = status === 'diterima'
      ? 'Pengajuan aktivitas stok kamu telah diterima oleh SPV.'
      : 'Pengajuan aktivitas stok kamu telah ditolak oleh SPV.';

    await client.query(
      `INSERT INTO notifications (user_id, type, message, ref_id)
       VALUES ($1, $2, $3, $4)`,
      [
        reviewedActivity.user_id,
        'review_aktivitas',
        message,
        reviewedActivity.id,
      ]
    );

    await client.query('COMMIT');

    return reviewedActivity;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

module.exports = {
  getPendingActivityReviews,
  updateActivityReview,
};
