const pool = require('../config/db');

const getStockSummary = async ({
  days = 30,
  warehouse_id = '',
  category = '',
} = {}) => {
  const period = Math.min(Math.max(Number(days) || 30, 7), 365);
  const previousPeriodStart = period * 2;

  const filters = [];
  const filterValues = [];

  if (warehouse_id) {
    filterValues.push(warehouse_id);
    filters.push(`s.warehouse_id = $${filterValues.length}`);
  }

  if (category) {
    filterValues.push(category);
    filters.push(`p.category = $${filterValues.length}`);
  }

  const stockFilter = filters.length
    ? `AND ${filters.join(' AND ')}`
    : '';

  const transactionFilters = [];
  const transactionValues = [period, warehouse_id, category];

  if (warehouse_id) {
    transactionFilters.push(`sci.warehouse_id::text = $2`);
  }

  if (category) {
    transactionFilters.push(`p.category = $3`);
  }

  const transactionFilter = transactionFilters.length
    ? `AND ${transactionFilters.join(' AND ')}`
    : '';

  const [
    totalsResult,
    warehouseResult,
    flowResult,
    previousFlowResult,
    topMovedResult,
    categoryResult,
    transferResult,
    reconciliationResult,
    differencesResult,
  ] = await Promise.all([
    pool.query(
      `SELECT
        COUNT(DISTINCT p.id)::int AS skus,
        COALESCE(SUM(s.quantity), 0)::int AS units
      FROM products p
      LEFT JOIN stocks s ON s.product_id = p.id
      WHERE p.deleted_at IS NULL ${stockFilter}`,
      filterValues
    ),

    pool.query(
      `SELECT
        w.id AS warehouse_id,
        w.code,
        w.name,
        COALESCE(SUM(COALESCE(s.quantity, 0)), 0)::int AS units,
        COUNT(DISTINCT CASE
          WHEN COALESCE(s.quantity, 0) = 0 THEN p.id
        END)::int AS empty_skus
      FROM warehouses w
      CROSS JOIN products p
      LEFT JOIN stocks s
        ON s.warehouse_id = w.id
        AND s.product_id = p.id
      WHERE p.deleted_at IS NULL
        AND ($1 = '' OR w.id::text = $1)
        AND ($2 = '' OR p.category = $2)
      GROUP BY w.id, w.code, w.name
      ORDER BY w.name`,
      [warehouse_id, category]
    ),

    pool.query(
      `SELECT
        DATE(sc.created_at) AS date,
        COALESCE(SUM(CASE
          WHEN sci.activity_type = 'masuk' THEN sci.quantity
          ELSE 0
        END), 0)::int AS "in",
        COALESCE(SUM(CASE
          WHEN sci.activity_type = 'keluar' THEN sci.quantity
          ELSE 0
        END), 0)::int AS "out"
      FROM stock_commits sc
      JOIN stock_commit_items sci ON sci.commit_id = sc.id
      JOIN products p ON p.id = sci.product_id
      WHERE sc.status = 'diterima'
        AND sc.created_at >= NOW() - ($1::int * INTERVAL '1 day')
        AND p.deleted_at IS NULL
        AND sci.activity_type IN ('masuk', 'keluar')
        AND ($2 = '' OR sci.warehouse_id::text = $2)
        AND ($3 = '' OR p.category = $3)
      GROUP BY DATE(sc.created_at)
      ORDER BY date`,
      transactionValues
    ),

    pool.query(
      `SELECT
        COALESCE(SUM(CASE
          WHEN sci.activity_type = 'masuk' THEN sci.quantity
          ELSE 0
        END), 0)::int AS in_units,
        COALESCE(SUM(CASE
          WHEN sci.activity_type = 'keluar' THEN sci.quantity
          ELSE 0
        END), 0)::int AS out_units
      FROM stock_commits sc
      JOIN stock_commit_items sci ON sci.commit_id = sc.id
      JOIN products p ON p.id = sci.product_id
      WHERE sc.status = 'diterima'
        AND sc.created_at >= NOW() - ($1::int * INTERVAL '1 day')
        AND sc.created_at < NOW() - ($2::int * INTERVAL '1 day')
        AND p.deleted_at IS NULL
        AND sci.activity_type IN ('masuk', 'keluar')
        AND ($3 = '' OR sci.warehouse_id::text = $3)
        AND ($4 = '' OR p.category = $4)`,
      [previousPeriodStart, period, warehouse_id, category]
    ),

    pool.query(
      `SELECT
        p.code AS product_code,
        p.name AS product_name,
        SUM(sci.quantity)::int AS moved_units
      FROM stock_commits sc
      JOIN stock_commit_items sci ON sci.commit_id = sc.id
      JOIN products p ON p.id = sci.product_id
      WHERE sc.status = 'diterima'
        AND sc.created_at >= NOW() - ($1::int * INTERVAL '1 day')
        AND p.deleted_at IS NULL
        AND sci.activity_type IN ('masuk', 'keluar')
        AND ($2 = '' OR sci.warehouse_id::text = $2)
        AND ($3 = '' OR p.category = $3)
      GROUP BY p.id, p.code, p.name
      ORDER BY moved_units DESC
      LIMIT 5`,
      transactionValues
    ),

    pool.query(
      `SELECT
        p.category,
        COALESCE(SUM(s.quantity), 0)::int AS units
      FROM products p
      LEFT JOIN stocks s ON s.product_id = p.id
      WHERE p.deleted_at IS NULL
        AND ($1 = '' OR s.warehouse_id::text = $1)
        AND ($2 = '' OR p.category = $2)
      GROUP BY p.category
      ORDER BY p.category`,
      [warehouse_id, category]
    ),

    pool.query(
      `SELECT
        source.code AS from_code,
        source.name AS from_name,
        target.code AS to_code,
        target.name AS to_name,
        COUNT(DISTINCT sc.id)::int AS count,
        COALESCE(SUM(out_item.quantity), 0)::int AS units
      FROM stock_commits sc
      JOIN stock_commit_items out_item
        ON out_item.commit_id = sc.id
        AND out_item.activity_type = 'pindah_keluar'
      JOIN stock_commit_items in_item
        ON in_item.commit_id = out_item.commit_id
        AND in_item.product_id = out_item.product_id
        AND in_item.activity_type = 'pindah_masuk'
        AND in_item.quantity = out_item.quantity
      JOIN products p ON p.id = out_item.product_id
      JOIN warehouses source ON source.id = out_item.warehouse_id
      JOIN warehouses target ON target.id = in_item.warehouse_id
      WHERE sc.status = 'diterima'
        AND sc.created_at >= NOW() - ($1::int * INTERVAL '1 day')
        AND p.deleted_at IS NULL
        AND (
          $2 = ''
          OR out_item.warehouse_id::text = $2
          OR in_item.warehouse_id::text = $2
        )
        AND ($3 = '' OR p.category = $3)
      GROUP BY source.code, source.name, target.code, target.name
      ORDER BY count DESC`,
      [period, warehouse_id, category]
    ),

    pool.query(
      `SELECT
        matched_count AS matched,
        mismatch_count AS different,
        not_found_count AS not_found,
        created_at AS last_audited_at
      FROM import_batches
      ORDER BY created_at DESC
      LIMIT 1`
    ),

    pool.query(
      `SELECT
        COALESCE(ii.product_name, p.name, ii.product_code) AS name,
        COALESCE(ii.qty_import, 0) - COALESCE(ii.qty_system, 0) AS diff
      FROM import_items ii
      JOIN import_batches ib ON ib.id = ii.batch_id
      LEFT JOIN products p ON p.id = ii.product_id
      WHERE ib.id = (
        SELECT id FROM import_batches
        ORDER BY created_at DESC
        LIMIT 1
      )
        AND ii.result = 'beda_jumlah'
      ORDER BY ABS(
        COALESCE(ii.qty_import, 0) - COALESCE(ii.qty_system, 0)
      ) DESC
      LIMIT 5`
    ),
  ]);

  const totals = totalsResult.rows[0] || {};
  const previous = previousFlowResult.rows[0] || {};
  const latestBatch = reconciliationResult.rows[0];

  const percentageChange = (current, old) => {
    const nowValue = Number(current) || 0;
    const oldValue = Number(old) || 0;

    if (oldValue === 0) return nowValue > 0 ? 100 : 0;

    return Number((((nowValue - oldValue) / oldValue) * 100).toFixed(1));
  };

  return {
    totals: {
      skus: Number(totals.skus) || 0,
      units: Number(totals.units) || 0,
      in_units: flowResult.rows.reduce(
        (sum, row) => sum + Number(row.in || 0), 0
      ),
      out_units: flowResult.rows.reduce(
        (sum, row) => sum + Number(row.out || 0), 0
      ),
      in_change_pct: percentageChange(
        flowResult.rows.reduce((sum, row) => sum + Number(row.in || 0), 0),
        previous.in_units
      ),
      out_change_pct: percentageChange(
        flowResult.rows.reduce((sum, row) => sum + Number(row.out || 0), 0),
        previous.out_units
      ),
    },
    by_warehouse: warehouseResult.rows,
    flow: flowResult.rows,
    top_moved: topMovedResult.rows.map((row) => ({
      product: {
        code: row.product_code,
        name: row.product_name,
      },
      moved_units: Number(row.moved_units) || 0,
    })),
    by_category: categoryResult.rows,
    transfers: transferResult.rows.map((row) => ({
      from: { code: row.from_code, name: row.from_name },
      to: { code: row.to_code, name: row.to_name },
      count: Number(row.count) || 0,
      units: Number(row.units) || 0,
    })),
    reconciliation: latestBatch
      ? {
        source: 'KASIR_PINTAR',
        matched: Number(latestBatch.matched) || 0,
        different: Number(latestBatch.different) || 0,
        not_found: Number(latestBatch.not_found) || 0,
        last_audited_at: latestBatch.last_audited_at,
        differences: differencesResult.rows,
      }
      : null,
  };
};

module.exports = { getStockSummary };
