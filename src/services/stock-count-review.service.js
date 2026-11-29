const pool = require('../config/db');

const getDiscrepancies = async (user) => {
  let query = `
    SELECT
      scd.id,
      scd.stock_count_id,
      scd.status,
      scd.qty_recount,
      scd.recounted_by,
      scd.recounted_at,
      scd.validated_by,
      scd.validated_at,
      scd.note AS review_note,
      sc.product_id,
      p.code AS product_code,
      p.name AS product_name,
      sc.warehouse_id,
      w.name AS warehouse_name,
      sc.qty_system,
      sc.qty_physical,
      sc.difference,
      sc.note AS stock_count_note,
      u.name AS staff_name,
      sc.created_at
    FROM stock_count_discrepancies scd
    JOIN stock_counts sc ON sc.id = scd.stock_count_id
    JOIN products p ON p.id = sc.product_id
    JOIN warehouses w ON w.id = sc.warehouse_id
    JOIN users u ON u.id = sc.user_id
  `;

  const values = [];

  if (user.role === 'staff') {
    query += ' WHERE sc.user_id = $1';
    values.push(user.id);
  }

  query += ' ORDER BY scd.created_at DESC';

  const result = await pool.query(query, values);
  return result.rows;
};

const recountStockCount = async (id, userId, { qty_recount, note }) => {
  const result = await pool.query(
    `UPDATE stock_count_discrepancies scd
     SET
       qty_recount = $1,
       recounted_by = $2,
       recounted_at = NOW(),
       status = 'menunggu_validasi',
       note = $3,
       updated_at = NOW()
     FROM stock_counts sc
     WHERE scd.id = $4
       AND scd.stock_count_id = sc.id
       AND sc.user_id = $2
       AND scd.status IN ('belum_dicek', 'sedang_dicek_ulang')
     RETURNING scd.*`,
    [qty_recount, userId, note || null, id]
  );

  if (result.rows.length === 0) {
    const error = new Error(
      'Kasus selisih tidak ditemukan atau tidak dapat diperiksa ulang'
    );
    error.statusCode = 404;
    throw error;
  }

  return result.rows[0];
};

const validateStockCount = async (id, userId, { status, note }) => {
  const result = await pool.query(
    `UPDATE stock_count_discrepancies
     SET
       status = $1,
       validated_by = $2,
       validated_at = NOW(),
       note = COALESCE($3, note),
       updated_at = NOW()
     WHERE id = $4
       AND status = 'menunggu_validasi'
       AND qty_recount IS NOT NULL
     RETURNING *`,
    [status, userId, note || null, id]
  );

  if (result.rows.length === 0) {
    const error = new Error(
      'Kasus selisih tidak ditemukan atau belum menunggu validasi'
    );
    error.statusCode = 404;
    throw error;
  }

  return result.rows[0];
};

module.exports = {
  getDiscrepancies,
  recountStockCount,
  validateStockCount,
};
