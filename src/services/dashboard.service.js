const pool = require('../config/db');

const getDashboard = async () => {
  const summaryQuery = `
    SELECT
      (
        SELECT COUNT(*)::int
        FROM products
        WHERE deleted_at IS NULL
      ) AS total_products,

      (
        SELECT COALESCE(SUM(s.quantity), 0)::int
        FROM stocks s
        JOIN products p ON p.id = s.product_id
        WHERE p.deleted_at IS NULL
      ) AS total_stock,

      (
        SELECT COUNT(DISTINCT p.id)::int
        FROM stocks s
        JOIN products p ON p.id = s.product_id
        WHERE p.deleted_at IS NULL
          AND s.quantity <= p.min_stock
      ) AS low_stock_items,

      (
        SELECT COUNT(*)::int
        FROM (
          SELECT status FROM stock_count_discrepancies
          UNION ALL
          SELECT status FROM discrepancies
        ) AS all_discrepancies
        WHERE status <> 'selesai'
      ) AS open_discrepancies,

      (
        SELECT COUNT(*)::int
        FROM (
          SELECT status FROM stock_count_discrepancies
          UNION ALL
          SELECT status FROM discrepancies
        ) AS all_discrepancies
        WHERE status = 'selesai'
      ) AS resolved_discrepancies
  `;

  const warehouseQuery = `
    SELECT
      w.id AS warehouse_id,
      w.code AS warehouse_code,
      w.name AS warehouse_name,
      COALESCE(SUM(s.quantity), 0)::int AS total_stock
    FROM warehouses w
    LEFT JOIN stocks s ON s.warehouse_id = w.id
    LEFT JOIN products p
      ON p.id = s.product_id
      AND p.deleted_at IS NULL
    WHERE s.id IS NULL OR p.id IS NOT NULL
    GROUP BY w.id, w.code, w.name
    ORDER BY w.name ASC
  `;

  const [summaryResult, warehouseResult] = await Promise.all([
    pool.query(summaryQuery),
    pool.query(warehouseQuery),
  ]);

  return {
    summary: summaryResult.rows[0],
    stock_by_warehouse: warehouseResult.rows,
  };
};

module.exports = {
  getDashboard,
};
