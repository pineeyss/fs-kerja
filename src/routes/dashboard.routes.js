const express = require('express');
const dashboardController = require('../controllers/dashboard.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get(
  '/',
  authenticate,
  authorize('owner', 'spv'),
  dashboardController.getDashboard
);

module.exports = router;
