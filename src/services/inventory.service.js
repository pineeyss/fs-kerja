const pool = require('../config/db');

const getInventory = async ({ product_id, warehouse_id } = {}) => {
  const conditions = ['p.deleted_at IS NULL'];
  const params = [];
  let paramIndex = 1;

  if (product_id && product_id.trim() !== '') {
    conditions.push(`s.product_id = $${paramIndex}`);
    params.push(product_id.trim());
    paramIndex++;
  }

  if (warehouse_id && warehouse_id.trim() !== '') {
    conditions.push(`s.warehouse_id = $${paramIndex}`);
    params.push(warehouse_id.trim());
    paramIndex++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const query = `
    SELECT 
      p.id AS product_id,
      p.code AS product_code,
      p.name AS product_name,
      p.category,
      p.image_url,
      w.id AS warehouse_id,
      w.code AS warehouse_code,
      w.name AS warehouse_name,
      s.quantity,
      s.rack_location,
      p.min_stock,
      s.last_checked_at
    FROM stocks s
    JOIN products p ON s.product_id = p.id
    JOIN warehouses w ON s.warehouse_id = w.id
    ${whereClause}
    ORDER BY p.name ASC, w.name ASC
  `;

  try {
    const result = await pool.query(query, params);
    return result.rows;
  } catch (err) {
    if (err.code === '22P02') {
      const error = new Error('Format ID tidak valid');
      error.statusCode = 400;
      throw error;
    }
    throw err;
  }
};

module.exports = {
  getInventory,
};
