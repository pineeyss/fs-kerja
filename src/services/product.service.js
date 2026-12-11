const pool = require('../config/db');

const getProducts = async () => {
  const query = `
    SELECT 
      p.id,
      p.code,
      p.name,
      p.category,
      p.image_url,
      p.min_stock,
      COALESCE(
        json_agg(
          json_build_object(
            'warehouse_id', s.warehouse_id,
            'warehouse_code', w.code,
            'warehouse_name', w.name,
            'quantity', s.quantity,
            'rack_location', s.rack_location,
            'last_checked_at', s.last_checked_at
          )
        ) FILTER (WHERE s.id IS NOT NULL),
        '[]'::json
      ) AS stocks
    FROM products p
    LEFT JOIN stocks s ON p.id = s.product_id
    LEFT JOIN warehouses w ON s.warehouse_id = w.id
    WHERE p.deleted_at IS NULL
    GROUP BY p.id, p.code, p.name, p.category, p.image_url, p.min_stock
    ORDER BY p.name ASC
  `;

  const result = await pool.query(query);

  return result.rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    image_url: row.image_url,
    min_stock: row.min_stock,
    stocks: Array.isArray(row.stocks)
      ? row.stocks
      : typeof row.stocks === 'string'
      ? JSON.parse(row.stocks)
      : [],
  }));
};

const getProductById = async (id) => {
  const query = `
    SELECT 
      p.id,
      p.code,
      p.name,
      p.category,
      p.image_url,
      p.min_stock,
      COALESCE(
        json_agg(
          json_build_object(
            'warehouse_id', s.warehouse_id,
            'warehouse_code', w.code,
            'warehouse_name', w.name,
            'quantity', s.quantity,
            'rack_location', s.rack_location,
            'last_checked_at', s.last_checked_at
          )
        ) FILTER (WHERE s.id IS NOT NULL),
        '[]'::json
      ) AS stocks
    FROM products p
    LEFT JOIN stocks s ON p.id = s.product_id
    LEFT JOIN warehouses w ON s.warehouse_id = w.id
    WHERE p.deleted_at IS NULL AND p.id = $1
    GROUP BY p.id, p.code, p.name, p.category, p.image_url, p.min_stock
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    const error = new Error('Produk tidak ditemukan');
    error.statusCode = 404;
    throw error;
  }

  const row = result.rows[0];

  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    image_url: row.image_url,
    min_stock: row.min_stock,
    stocks: Array.isArray(row.stocks)
      ? row.stocks
      : typeof row.stocks === 'string'
      ? JSON.parse(row.stocks)
      : [],
  };
};

const createProduct = async ({ code, name, category, image_url, min_stock = 0 }) => {
  // 1. Cek keunikan kode produk
  const checkQuery = 'SELECT id FROM products WHERE code = $1 LIMIT 1';
  const existing = await pool.query(checkQuery, [code]);

  if (existing.rows.length > 0) {
    const error = new Error(`Kode produk '${code}' sudah digunakan`);
    error.statusCode = 400;
    throw error;
  }

  // 2. Insert produk baru (tanpa mengubah tabel stok)
  const insertQuery = `
    INSERT INTO products (code, name, category, image_url, min_stock)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id, code, name, category, image_url, min_stock
  `;
  const values = [code, name, category, image_url || null, min_stock];

  try {
    const result = await pool.query(insertQuery, values);
    return result.rows[0];
  } catch (err) {
    if (err.code === '23505') {
      const error = new Error(`Kode produk '${code}' sudah digunakan`);
      error.statusCode = 400;
      throw error;
    }
    throw err;
  }
};

const updateProduct = async (id, updateData) => {
  // 1. Cek apakah produk ada dan belum soft-deleted
  const checkProduct = await pool.query(
    'SELECT id, code FROM products WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
    [id]
  );

  if (checkProduct.rows.length === 0) {
    const error = new Error('Produk tidak ditemukan');
    error.statusCode = 404;
    throw error;
  }

  // 2. Jika kode produk diubah, cek apakah sudah digunakan oleh produk lain
  if (updateData.code && updateData.code !== checkProduct.rows[0].code) {
    const checkCode = await pool.query(
      'SELECT id FROM products WHERE code = $1 AND id != $2 LIMIT 1',
      [updateData.code, id]
    );

    if (checkCode.rows.length > 0) {
      const error = new Error(`Kode produk '${updateData.code}' sudah digunakan`);
      error.statusCode = 400;
      throw error;
    }
  }

  // 3. Bangun parameterized dynamic update query
  const setClauses = [];
  const values = [];
  let paramIndex = 1;

  if (updateData.code !== undefined) {
    setClauses.push(`code = $${paramIndex}`);
    values.push(updateData.code);
    paramIndex++;
  }

  if (updateData.name !== undefined) {
    setClauses.push(`name = $${paramIndex}`);
    values.push(updateData.name);
    paramIndex++;
  }

  if (updateData.category !== undefined) {
    setClauses.push(`category = $${paramIndex}`);
    values.push(updateData.category);
    paramIndex++;
  }

  if (updateData.image_url !== undefined) {
    setClauses.push(`image_url = $${paramIndex}`);
    values.push(updateData.image_url || null);
    paramIndex++;
  }

  if (updateData.min_stock !== undefined) {
    setClauses.push(`min_stock = $${paramIndex}`);
    values.push(updateData.min_stock);
    paramIndex++;
  }

  if (setClauses.length === 0) {
    const getQuery = 'SELECT id, code, name, category, image_url, min_stock FROM products WHERE id = $1';
    const current = await pool.query(getQuery, [id]);
    return current.rows[0];
  }

  const query = `
    UPDATE products
    SET ${setClauses.join(', ')}
    WHERE id = $${paramIndex} AND deleted_at IS NULL
    RETURNING id, code, name, category, image_url, min_stock
  `;
  values.push(id);

  try {
    const result = await pool.query(query, values);
    if (result.rows.length === 0) {
      const error = new Error('Produk tidak ditemukan');
      error.statusCode = 404;
      throw error;
    }
    return result.rows[0];
  } catch (err) {
    if (err.code === '23505') {
      const error = new Error(`Kode produk '${updateData.code}' sudah digunakan`);
      error.statusCode = 400;
      throw error;
    }
    throw err;
  }
};

const deleteProduct = async (id) => {
  const query = `
    UPDATE products
    SET deleted_at = NOW()
    WHERE id = $1 AND deleted_at IS NULL
    RETURNING id
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    const error = new Error('Produk tidak ditemukan');
    error.statusCode = 404;
    throw error;
  }

  return true;
};

module.exports = {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
