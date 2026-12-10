const express = require('express');
const reportController = require('../controllers/report.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');

const router = express.Router();

router.get(
  '/stock-summary',
  authenticate,
  authorize('owner', 'spv'),
  reportController.getStockSummary
);

module.exports = router;
