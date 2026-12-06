const jwt = require('jsonwebtoken');
const jwtConfig = require('../config/jwt');

const authenticate = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({
      success: false,
      code: 'UNAUTHORIZED',
      message: 'Token autentikasi diperlukan',
    });
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Token tidak valid atau sudah kedaluwarsa',
    });
  }

  const token = parts[1];
  const secret = jwtConfig.secret || process.env.JWT_SECRET;

  try {
    const decoded = jwt.verify(token, secret);
    req.user = decoded;
    return next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      code: 'INVALID_TOKEN',
      message: 'Token tidak valid atau sudah kedaluwarsa',
    });
  }
};

module.exports = authenticate;
