
const pool = require('../config/db');

/**
 * Ambil stok saat ini dengan row-level lock.
 */
const getLockedStock = async (client, productId, warehouseId) => {
  const result = await client.query(
    `SELECT quantity FROM stocks
     WHERE product_id = $1 AND warehouse_id = $2
     FOR UPDATE`,
    [productId, warehouseId]
  );

  return result.rows.length > 0 ? result.rows[0].quantity : 0;
};

/**
 * UPSERT stok produk di gudang.
 */
const upsertStock = async (client, productId, warehouseId, newQuantity) => {
  await client.query(
    `INSERT INTO stocks (product_id, warehouse_id, quantity)
     VALUES ($1, $2, $3)
     ON CONFLICT (product_id, warehouse_id)
     DO UPDATE SET quantity = EXCLUDED.quantity`,
    [productId, warehouseId, newQuantity]
  );
};

/**
 * Menambahkan detail item transaksi.
 */
const insertCommitItem = async (
  client,
  commitId,
  productId,
  warehouseId,
  activityType,
  quantity,
  qtyBefore,
  qtyAfter,
  reason = null
) => {
  const result = await client.query(
    `INSERT INTO stock_commit_items
       (commit_id, product_id, warehouse_id, activity_type,
        quantity, qty_before, qty_after, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, commit_id, product_id, warehouse_id,
               activity_type, quantity, qty_before, qty_after, reason`,
    [
      commitId,
      productId,
      warehouseId,
      activityType,
      quantity,
      qtyBefore,
      qtyAfter,
      reason,
    ]
  );

  return result.rows[0];
};

/**
 * Validasi produk.
 */
const validateProduct = async (client, productId) => {
  const result = await client.query(
    `SELECT id FROM products
     WHERE id = $1 AND deleted_at IS NULL
     LIMIT 1`,
    [productId]
  );

  if (result.rows.length === 0) {
    const error = new Error(
      `Produk dengan ID ${productId} tidak ditemukan atau sudah dihapus`
    );
    error.statusCode = 404;
    throw error;
  }
};

/**
 * Validasi gudang.
 */
const validateWarehouse = async (
  client,
  warehouseId,
  label = 'Gudang'
) => {
  const result = await client.query(
    `SELECT id FROM warehouses WHERE id = $1 LIMIT 1`,
    [warehouseId]
  );

  if (result.rows.length === 0) {
    const error = new Error(
      `${label} dengan ID ${warehouseId} tidak ditemukan`
    );
    error.statusCode = 404;
    throw error;
  }
};

/**
 * Memproses satu item transaksi.
 */
const processItem = async (client, commitId, item) => {
  const {
    activity_type,
    product_id,
    warehouse_id,
    target_warehouse_id,
    quantity,
    reason,
  } = item;

  await validateProduct(client, product_id);
  await validateWarehouse(client, warehouse_id);

  const insertedItems = [];

  if (activity_type === 'masuk') {
    const qtyBefore = await getLockedStock(
      client, product_id, warehouse_id
    );
    const qtyAfter = qtyBefore + quantity;

    await upsertStock(client, product_id, warehouse_id, qtyAfter);

    const ci = await insertCommitItem(
      client, commitId, product_id, warehouse_id,
      'masuk', quantity, qtyBefore, qtyAfter
    );

    insertedItems.push(ci);

  } else if (activity_type === 'keluar') {
    const qtyBefore = await getLockedStock(
      client, product_id, warehouse_id
    );

    if (qtyBefore < quantity) {
      const error = new Error(
        `Stok tidak mencukupi untuk produk ${product_id} ` +
        `di gudang ${warehouse_id}. Stok tersedia: ${qtyBefore}, ` +
        `jumlah diminta: ${quantity}`
      );
      error.statusCode = 400;
      throw error;
    }

    const qtyAfter = qtyBefore - quantity;

    await upsertStock(client, product_id, warehouse_id, qtyAfter);

    const ci = await insertCommitItem(
      client, commitId, product_id, warehouse_id,
      'keluar', quantity, qtyBefore, qtyAfter
    );

    insertedItems.push(ci);

  } else if (activity_type === 'pindah') {
    await validateWarehouse(
      client, target_warehouse_id, 'Gudang tujuan'
    );

    if (warehouse_id === target_warehouse_id) {
      const error = new Error(
        'Gudang asal dan gudang tujuan tidak boleh sama'
      );
      error.statusCode = 400;
      throw error;
    }

    const [firstId, secondId] = [
      warehouse_id,
      target_warehouse_id,
    ].sort();

    await getLockedStock(client, product_id, firstId);
    await getLockedStock(client, product_id, secondId);

    const srcResult = await client.query(
      `SELECT quantity FROM stocks
       WHERE product_id = $1 AND warehouse_id = $2`,
      [product_id, warehouse_id]
    );

    const tgtResult = await client.query(
      `SELECT quantity FROM stocks
       WHERE product_id = $1 AND warehouse_id = $2`,
      [product_id, target_warehouse_id]
    );

    const qtyBeforeSource =
      srcResult.rows.length > 0 ? srcResult.rows[0].quantity : 0;

    const qtyBeforeTarget =
      tgtResult.rows.length > 0 ? tgtResult.rows[0].quantity : 0;

    if (qtyBeforeSource < quantity) {
      const error = new Error(
        `Stok tidak mencukupi di gudang asal ${warehouse_id}. ` +
        `Stok tersedia: ${qtyBeforeSource}, jumlah diminta: ${quantity}`
      );
      error.statusCode = 400;
      throw error;
    }

    const qtyAfterSource = qtyBeforeSource - quantity;
    const qtyAfterTarget = qtyBeforeTarget + quantity;

    await upsertStock(
      client, product_id, warehouse_id, qtyAfterSource
    );

    await upsertStock(
      client, product_id, target_warehouse_id, qtyAfterTarget
    );

    const ciKeluar = await insertCommitItem(
      client, commitId, product_id, warehouse_id,
      'pindah_keluar', quantity,
      qtyBeforeSource, qtyAfterSource
    );

    const ciMasuk = await insertCommitItem(
      client, commitId, product_id, target_warehouse_id,
      'pindah_masuk', quantity,
      qtyBeforeTarget, qtyAfterTarget
    );

    insertedItems.push(ciKeluar, ciMasuk);

  } else if (activity_type === 'penyesuaian') {
    const qtyBefore = await getLockedStock(
      client, product_id, warehouse_id
    );

    const qtyAfter = quantity;
    const delta = Math.abs(qtyAfter - qtyBefore);

    await upsertStock(client, product_id, warehouse_id, qtyAfter);

    const ci = await insertCommitItem(
      client, commitId, product_id, warehouse_id,
      'penyesuaian', delta, qtyBefore, qtyAfter, reason
    );

    insertedItems.push(ci);
  }

  return insertedItems;
};

/**
 * POST: Membuat transaksi stok baru secara atomik.
 */
const createStockTransaction = async (userId, { message, items }) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const commitResult = await client.query(
      `INSERT INTO stock_commits (user_id, message, status)
       VALUES ($1, $2, 'diajukan')
       RETURNING id, user_id, message, status, created_at`,
      [userId, message || null]
    );

    const commit = commitResult.rows[0];
    const allCommitItems = [];

    for (const item of items) {
      const inserted = await processItem(client, commit.id, item);
      allCommitItems.push(...inserted);
    }

    const lowStockAlerts = [];
    const alertedStocks = new Set();

    for (const item of allCommitItems) {
      const stockKey = `${item.product_id}:${item.warehouse_id}`;

      if (alertedStocks.has(stockKey)) continue;

      const productResult = await client.query(
        `SELECT p.code, p.name, p.min_stock, w.name AS warehouse_name
         FROM products p
         JOIN warehouses w ON w.id = $2
         WHERE p.id = $1 AND p.deleted_at IS NULL`,
        [item.product_id, item.warehouse_id]
      );

      if (productResult.rows.length === 0) continue;

      const product = productResult.rows[0];

      if (
        Number(item.qty_before) > Number(product.min_stock) &&
        Number(item.qty_after) <= Number(product.min_stock)
      ) {
        alertedStocks.add(stockKey);
        lowStockAlerts.push({
          product_id: item.product_id,
          message:
            `Stok ${product.name} (${product.code}) di ` +
            `${product.warehouse_name} mencapai batas minimum ` +
            `(${product.min_stock}). Stok saat ini: ${item.qty_after}.`,
        });
      }
    }

    if (lowStockAlerts.length > 0) {
      const recipients = await client.query(
        `SELECT id FROM users
         WHERE role IN ('owner', 'spv')
           AND is_active = TRUE
           AND deleted_at IS NULL`
      );

      for (const alert of lowStockAlerts) {
        for (const recipient of recipients.rows) {
          await client.query(
            `INSERT INTO notifications (user_id, type, message, ref_id)
             VALUES ($1, 'stok_rendah', $2, $3)`,
            [recipient.id, alert.message, alert.product_id]
          );
        }
      }
    }

    const spvResult = await client.query(
      `SELECT id FROM users
       WHERE role = 'spv'
         AND is_active = TRUE
         AND deleted_at IS NULL`
    );

    for (const spv of spvResult.rows) {
      await client.query(
        `INSERT INTO notifications (user_id, type, message, ref_id)
         VALUES ($1, $2, $3, $4)`,
        [
          spv.id,
          'pengajuan_aktivitas',
          'Ada pengajuan aktivitas stok baru yang perlu ditinjau.',
          commit.id,
        ]
      );
    }

    await client.query('COMMIT');

    return {
      id: commit.id,
      user_id: commit.user_id,
      message: commit.message,
      status: commit.status,
      created_at: commit.created_at,
      items: allCommitItems,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

/**
 * GET: Mengambil seluruh riwayat transaksi stok.
 */


/**
 * GET: Mengambil riwayat transaksi stok.
 * Owner dan SPV melihat seluruh riwayat.
 * Staff hanya melihat transaksi miliknya sendiri.
 */
const getStockTransactions = async (userId, role) => {
  const result = await pool.query(
    `
    SELECT
      sc.id,
      sc.user_id,
      u.name AS user_name,
      u.role AS user_role,
      sc.message,
      sc.status,
      sc.reviewed_by,
      reviewer.name AS reviewer_name,
      sc.reviewed_at,
      sc.review_note,
      sc.related_commit_id,
      sc.created_at,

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
    LEFT JOIN users u ON u.id = sc.user_id
    LEFT JOIN users reviewer ON reviewer.id = sc.reviewed_by
    LEFT JOIN stock_commit_items sci ON sci.commit_id = sc.id
    LEFT JOIN products p ON p.id = sci.product_id
    LEFT JOIN warehouses w ON w.id = sci.warehouse_id

    WHERE ($2 <> 'staff' OR sc.user_id = $1)

    GROUP BY sc.id, u.id, reviewer.id
    ORDER BY sc.created_at DESC
    `,
    [userId, role]
  );

  return result.rows;
};


module.exports = {
  createStockTransaction,
  getStockTransactions,
};
