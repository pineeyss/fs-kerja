const express = require('express');
const stockTransactionController = require('../controllers/stock-transaction.controller');
const authenticate = require('../middlewares/authenticate');
const validate = require('../middlewares/validate');
const { createStockTransactionSchema } = require('../validations/stock-transaction.schema');

const router = express.Router();

router.get(
  '/',
  authenticate,
  stockTransactionController.getStockTransactions
);

router.post(
  '/',
  authenticate,
  validate(createStockTransactionSchema),
  stockTransactionController.createStockTransaction
);

module.exports = router;
