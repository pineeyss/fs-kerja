const express = require('express');
const stockCountReviewController = require('../controllers/stock-count-review.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');

const {
  recountStockCountSchema,
  validateStockCountSchema,
} = require('../validations/stock-count-review.schema');

const router = express.Router();

router.get(
  '/discrepancies',
  authenticate,
  authorize('owner', 'staff', 'spv'),
  stockCountReviewController.getDiscrepancies
);

router.patch(
  '/discrepancies/:id/recount',
  authenticate,
  authorize('staff'),
  validate(recountStockCountSchema),
  stockCountReviewController.recountStockCount
);

router.patch(
  '/discrepancies/:id/validate',
  authenticate,
  authorize('spv'),
  validate(validateStockCountSchema),
  stockCountReviewController.validateStockCount
);

module.exports = router;
