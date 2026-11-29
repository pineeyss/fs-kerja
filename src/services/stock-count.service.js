const pool = require('../config/db');

const createStockCount = async (
  userId,
  { product_id, warehouse_id, qty_physical, note }
) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query('BEGIN');
    transactionStarted = true;

    const productResult = await client.query(
      `SELECT id FROM products
       WHERE id = $1 AND deleted_at IS NULL
       LIMIT 1`,
      [product_id]
    );

    if (productResult.rows.length === 0) {
      const error = new Error(
        'Produk tidak ditemukan atau sudah dihapus'
      );
      error.statusCode = 404;
      throw error;
    }

    const warehouseResult = await client.query(
      `SELECT id FROM warehouses
       WHERE id = $1
       LIMIT 1`,
      [warehouse_id]
    );

    if (warehouseResult.rows.length === 0) {
      const error = new Error('Gudang tidak ditemukan');
      error.statusCode = 404;
      throw error;
    }

    const stockResult = await client.query(
      `SELECT quantity FROM stocks
       WHERE product_id = $1
         AND warehouse_id = $2
       FOR UPDATE`,
      [product_id, warehouse_id]
    );

    const qty_system = stockResult.rows.length > 0
      ? stockResult.rows[0].quantity
      : 0;

    const difference = qty_physical - qty_system;

    const result = await client.query(
      `INSERT INTO stock_counts (
        product_id,
        warehouse_id,
        user_id,
        qty_system,
        qty_physical,
        difference,
        note
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *`,
      [
        product_id,
        warehouse_id,
        userId,
        qty_system,
        qty_physical,
        difference,
        note || null,
      ]
    );

    const stockCount = result.rows[0];

    if (difference !== 0) {
      await client.query(
        `INSERT INTO stock_count_discrepancies (
          stock_count_id,
          status
        )
        VALUES ($1, 'belum_dicek')`,
        [stockCount.id]
      );
    }

    await client.query(
      `UPDATE stocks
       SET last_checked_at = NOW()
       WHERE product_id = $1
         AND warehouse_id = $2`,
      [product_id, warehouse_id]
    );

    await client.query('COMMIT');
    transactionStarted = false;

    return stockCount;

  } catch (err) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }

    if (err.code === '22P02') {
      const error = new Error('Format ID tidak valid');
      error.statusCode = 400;
      throw error;
    }

    throw err;

  } finally {
    client.release();
  }
};

const getStockCounts = async (user) => {
  let query = `
    SELECT
      sc.id,
      sc.product_id,
      p.code AS product_code,
      p.name AS product_name,
      sc.warehouse_id,
      w.name AS warehouse_name,
      sc.user_id,
      u.name AS staff_name,
      sc.qty_system,
      sc.qty_physical,
      sc.difference,
      sc.note,
      sc.created_at,
      scd.id AS discrepancy_id,
      scd.status AS discrepancy_status,
      scd.qty_recount,
      scd.recounted_at,
      scd.validated_at
    FROM stock_counts sc
    JOIN products p ON p.id = sc.product_id
    JOIN warehouses w ON w.id = sc.warehouse_id
    JOIN users u ON u.id = sc.user_id
    LEFT JOIN stock_count_discrepancies scd
      ON scd.stock_count_id = sc.id
  `;

  const values = [];

  if (user.role === 'staff') {
    query += ' WHERE sc.user_id = $1';
    values.push(user.id);
  }

  query += ' ORDER BY sc.created_at DESC';

  const result = await pool.query(query, values);
  return result.rows;
};

module.exports = {
  createStockCount,
  getStockCounts,
};
