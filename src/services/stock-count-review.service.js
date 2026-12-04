
const pool = require('../config/db');

const getDiscrepancies = async (user) => {
  const query = `
    SELECT *
    FROM (
      -- Kasus dari Stock Opname fisik
      SELECT
        scd.id,
        scd.stock_count_id,
        'PHYSICAL_COUNT'::text AS source,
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
        w.code AS warehouse_code,
        sc.qty_system,
        sc.qty_physical,
        sc.difference,
        sc.note AS stock_count_note,
        staff.name AS staff_name,
        scd.created_at,
        scd.updated_at,
        NULL::text AS import_filename,
        NULL::text AS uploaded_by_name
      FROM stock_count_discrepancies scd
      JOIN stock_counts sc ON sc.id = scd.stock_count_id
      JOIN products p ON p.id = sc.product_id
      JOIN warehouses w ON w.id = sc.warehouse_id
      JOIN users staff ON staff.id = sc.user_id
      WHERE ($1::text <> 'staff' OR sc.user_id = $2::uuid)

      UNION ALL

      -- Kasus dari import Kasir Pintar
      SELECT
        d.id,
        NULL::uuid AS stock_count_id,
        'KASIR_PINTAR'::text AS source,
        d.status,
        d.qty_recount,
        d.recounted_by,
        d.recounted_at,
        d.validated_by,
        d.validated_at,
        d.note AS review_note,
        d.product_id,
        COALESCE(p.code, ii.product_code) AS product_code,
        COALESCE(p.name, ii.product_name) AS product_name,
        d.warehouse_id,
        w.name AS warehouse_name,
        w.code AS warehouse_code,
        d.qty_system,
        d.qty_import AS qty_physical,
        d.difference,
        d.note AS stock_count_note,
        NULL::text AS staff_name,
        d.created_at,
        d.updated_at,
        ib.filename AS import_filename,
        uploader.name AS uploaded_by_name
      FROM discrepancies d
      JOIN import_items ii ON ii.id = d.import_item_id
      JOIN import_batches ib ON ib.id = ii.batch_id
      LEFT JOIN products p ON p.id = d.product_id
      LEFT JOIN warehouses w ON w.id = d.warehouse_id
      LEFT JOIN users uploader ON uploader.id = ib.uploaded_by
      WHERE $1::text <> 'staff'
    ) AS combined
    ORDER BY created_at DESC
  `;

  const result = await pool.query(query, [user.role, user.id]);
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
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const result = await client.query(
      `UPDATE stock_count_discrepancies scd
       SET
         status = $1,
         validated_by = $2,
         validated_at = NOW(),
         note = COALESCE($3, scd.note),
         updated_at = NOW()
       FROM stock_counts sc
       WHERE scd.id = $4
         AND scd.stock_count_id = sc.id
         AND scd.status = 'menunggu_validasi'
         AND scd.qty_recount IS NOT NULL
       RETURNING scd.*, sc.user_id AS staff_id`,
      [status, userId, note || null, id]
    );

    if (result.rows.length === 0) {
      const error = new Error(
        'Kasus selisih tidak ditemukan atau belum menunggu validasi'
      );
      error.statusCode = 404;
      throw error;
    }

    const { staff_id, ...validatedDiscrepancy } = result.rows[0];

    await client.query(
      `INSERT INTO notifications (user_id, type, message, ref_id)
       VALUES ($1, $2, $3, $4)`,
      [
        staff_id,
        'validasi_selisih_stok',
        'Hasil pemeriksaan ulang stok kamu telah divalidasi oleh SPV.',
        id,
      ]
    );

    await client.query('COMMIT');

    return validatedDiscrepancy;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

module.exports = {
  getDiscrepancies,
  recountStockCount,
  validateStockCount,
};
