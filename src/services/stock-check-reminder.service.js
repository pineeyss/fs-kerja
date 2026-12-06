const pool = require('../config/db');

const runStockCheckReminders = async () => {
  const result = await pool.query(`
    INSERT INTO notifications (user_id, type, message, ref_id)
    SELECT
      u.id,
      'pengingat_pemeriksaan',
      'Stok ' || p.name || ' (' || p.code || ') di ' ||
      w.name || ' belum diperiksa selama 7 hari atau lebih.',
      s.id
    FROM stocks s
    JOIN products p ON p.id = s.product_id
    JOIN warehouses w ON w.id = s.warehouse_id
    CROSS JOIN users u
    WHERE p.deleted_at IS NULL
      AND (
        s.last_checked_at IS NULL
        OR s.last_checked_at <= NOW() - INTERVAL '7 days'
      )
      AND u.role IN ('owner', 'spv')
      AND u.is_active = TRUE
      AND u.deleted_at IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM notifications n
        WHERE n.user_id = u.id
          AND n.type = 'pengingat_pemeriksaan'
          AND n.ref_id = s.id
          AND n.created_at > NOW() - INTERVAL '7 days'
      )
    RETURNING id
  `);

  console.log(
    `Pengecekan pengingat stok selesai. Notifikasi baru: ${result.rowCount}`
  );
};

module.exports = { runStockCheckReminders };
