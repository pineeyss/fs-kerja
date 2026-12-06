const express = require('express');
const stockCountController = require('../controllers/stock-count.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');

const {
  createStockCountSchema,
} = require('../validations/stock-count.schema');

const router = express.Router();

router.get(
  '/',
  authenticate,
  authorize('owner', 'spv', 'staff'),
  stockCountController.getStockCounts
);

router.post(
  '/',
  authenticate,
  authorize('staff'),
  validate(createStockCountSchema),
  stockCountController.createStockCount
);

module.exports = router;
