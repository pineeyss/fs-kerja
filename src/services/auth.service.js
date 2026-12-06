const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const jwtConfig = require('../config/jwt');

const login = async (emailOrData, maybePassword) => {
  let email;
  let password;

  if (typeof emailOrData === 'object' && emailOrData !== null) {
    email = emailOrData.email;
    password = emailOrData.password;
  } else {
    email = emailOrData;
    password = maybePassword;
  }

  // Cari user berdasarkan email
  const query = 'SELECT * FROM users WHERE email = $1 LIMIT 1';
  const result = await pool.query(query, [email]);
  const user = result.rows[0];

  // Jika user tidak ditemukan
  if (!user) {
    const error = new Error('User tidak ditemukan');
    error.statusCode = 401;
    throw error;
  }

  // Jika user tidak aktif
  if (user.is_active === false) {
    const error = new Error('User tidak aktif');
    error.statusCode = 403;
    throw error;
  }

  // Bandingkan password dengan hash dari database
  const passwordHash = user.password_hash || user.password;
  const isPasswordMatch = await bcrypt.compare(password, passwordHash);

  if (!isPasswordMatch) {
    const error = new Error('Password salah');
    error.statusCode = 401;
    throw error;
  }

  // Buat JWT dengan payload user ID dan role
  const token = jwt.sign(
    {
      id: user.id,
      role: user.role,
    },
    jwtConfig.secret,
    {
      expiresIn: jwtConfig.expiresIn,
    }
  );

  // Return token dan data user yang aman (tanpa password / password_hash)
  return {
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
};

module.exports = {
  login,
};
