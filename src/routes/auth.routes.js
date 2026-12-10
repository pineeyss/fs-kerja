const express = require('express');
const {
  login,
  getMe,
  createStreamlitTicket,
  exchangeStreamlitTicket,
} = require('../controllers/auth.controller');
const validate = require('../middlewares/validate');
const authenticate = require('../middlewares/authenticate');
const { loginSchema } = require('../validations/auth.schema');

const router = express.Router();

router.post('/login', validate(loginSchema), login);
router.get('/me', authenticate, getMe);

// Membuat tiket dari sesi login website.
router.post('/streamlit-ticket', authenticate, createStreamlitTicket);

// Menukar tiket menjadi identitas pengguna untuk Streamlit.
router.post('/streamlit-ticket/exchange', exchangeStreamlitTicket);

module.exports = router;
