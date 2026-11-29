const bcrypt = require('bcryptjs');
const pool = require('../config/db');

const getUsers = async ({ page = 1, limit = 10, search, role, status } = {}) => {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, parseInt(limit, 10) || 10);
  const offset = (pageNum - 1) * limitNum;

  const conditions = ['deleted_at IS NULL'];
  const params = [];
  let paramIndex = 1;

  if (search && search.trim() !== '') {
    conditions.push(`(name ILIKE $${paramIndex} OR email ILIKE $${paramIndex})`);
    params.push(`%${search.trim()}%`);
    paramIndex++;
  }

  if (role && role.trim() !== '') {
    conditions.push(`role = $${paramIndex}`);
    params.push(role.trim());
    paramIndex++;
  }

  if (status === 'active') {
    conditions.push(`is_active = $${paramIndex}`);
    params.push(true);
    paramIndex++;
  } else if (status === 'inactive') {
    conditions.push(`is_active = $${paramIndex}`);
    params.push(false);
    paramIndex++;
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  // 1. Query total data berdasarkan filter yang sama
  const countQuery = `SELECT COUNT(*) AS total FROM users ${whereClause}`;
  const countResult = await pool.query(countQuery, params);
  const total = parseInt(countResult.rows[0].total, 10) || 0;

  // 2. Query daftar user dengan pagination
  const listParams = [...params, limitNum, offset];
  const listQuery = `
    SELECT id, name, email, role, is_active, created_at
    FROM users
    ${whereClause}
    ORDER BY created_at DESC
    LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
  `;
  const listResult = await pool.query(listQuery, listParams);
  const users = listResult.rows;

  const totalPages = total === 0 ? 0 : Math.ceil(total / limitNum);

  return {
    users,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages,
    },
  };
};

const createUser = async ({ name, email, password, role, is_active = true }) => {
  // 1. Cek apakah email sudah terdaftar
  const checkEmailQuery = 'SELECT id FROM users WHERE email = $1 LIMIT 1';
  const existing = await pool.query(checkEmailQuery, [email]);

  if (existing.rows.length > 0) {
    const error = new Error('Email sudah terdaftar');
    error.statusCode = 400;
    throw error;
  }

  // 2. Hash password menggunakan bcryptjs
  const saltRounds = 10;
  const passwordHash = await bcrypt.hash(password, saltRounds);

  // 3. Simpan user baru ke database
  const insertQuery = `
    INSERT INTO users (name, email, password_hash, role, is_active)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id, name, email, role, is_active, created_at
  `;
  const values = [name, email, passwordHash, role, is_active];

  try {
    const result = await pool.query(insertQuery, values);
    return result.rows[0];
  } catch (err) {
    if (err.code === '23505') {
      const error = new Error('Email sudah terdaftar');
      error.statusCode = 400;
      throw error;
    }
    throw err;
  }
};

const updateUser = async (id, updateData = {}) => {
  // 1. Cek apakah user ada dan belum dihapus (soft delete)
  const checkUser = await pool.query(
    'SELECT id, email FROM users WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
    [id]
  );

  if (checkUser.rows.length === 0) {
    const error = new Error('User tidak ditemukan');
    error.statusCode = 404;
    throw error;
  }

  // 2. Jika email diubah, cek apakah sudah digunakan oleh user lain
  if (updateData.email && updateData.email !== checkUser.rows[0].email) {
    const checkEmail = await pool.query(
      'SELECT id FROM users WHERE email = $1 AND id != $2 LIMIT 1',
      [updateData.email, id]
    );

    if (checkEmail.rows.length > 0) {
      const error = new Error('Email sudah terdaftar');
      error.statusCode = 400;
      throw error;
    }
  }

  // 3. Bangun dynamic parameterized query untuk update (hanya field yang diizinkan)
  const setClauses = [];
  const values = [];
  let paramIndex = 1;

  if (updateData.name !== undefined) {
    setClauses.push(`name = $${paramIndex}`);
    values.push(updateData.name);
    paramIndex++;
  }

  if (updateData.email !== undefined) {
    setClauses.push(`email = $${paramIndex}`);
    values.push(updateData.email);
    paramIndex++;
  }

  if (updateData.role !== undefined) {
    setClauses.push(`role = $${paramIndex}`);
    values.push(updateData.role);
    paramIndex++;
  }

  if (updateData.is_active !== undefined) {
    setClauses.push(`is_active = $${paramIndex}`);
    values.push(updateData.is_active);
    paramIndex++;
  }

  // Jika tidak ada field yang diupdate, kembalikan data user saat ini
  if (setClauses.length === 0) {
    const getQuery = `
      SELECT id, name, email, role, is_active, created_at
      FROM users
      WHERE id = $1 AND deleted_at IS NULL
    `;
    const current = await pool.query(getQuery, [id]);
    return current.rows[0];
  }

  values.push(id);
  const updateQuery = `
    UPDATE users
    SET ${setClauses.join(', ')}
    WHERE id = $${paramIndex} AND deleted_at IS NULL
    RETURNING id, name, email, role, is_active, created_at
  `;

  try {
    const result = await pool.query(updateQuery, values);

    if (result.rows.length === 0) {
      const error = new Error('User tidak ditemukan');
      error.statusCode = 404;
      throw error;
    }

    return result.rows[0];
  } catch (err) {
    if (err.code === '23505') {
      const error = new Error('Email sudah terdaftar');
      error.statusCode = 400;
      throw error;
    }
    throw err;
  }
};

const deleteUser = async (id) => {
  const query = `
    UPDATE users
    SET deleted_at = NOW()
    WHERE id = $1 AND deleted_at IS NULL
    RETURNING id
  `;

  const result = await pool.query(query, [id]);

  if (result.rows.length === 0) {
    const error = new Error('User tidak ditemukan');
    error.statusCode = 404;
    throw error;
  }

  return true;
};

module.exports = {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
};
