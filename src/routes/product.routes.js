const express = require('express');
const productController = require('../controllers/product.controller');
const authenticate = require('../middlewares/authenticate');
const validate = require('../middlewares/validate');
const {
  createProductSchema,
  productIdParamSchema,
  updateProductSchema,
} = require('../validations/product.schema');

const router = express.Router();

router.get('/', authenticate, productController.getProducts);
router.get(
  '/:id',
  authenticate,
  validate(productIdParamSchema, 'params'),
  productController.getProductById
);
router.post(
  '/',
  authenticate,
  validate(createProductSchema),
  productController.createProduct
);
router.patch(
  '/:id',
  authenticate,
  validate(productIdParamSchema, 'params'),
  validate(updateProductSchema),
  productController.updateProduct
);
router.delete(
  '/:id',
  authenticate,
  validate(productIdParamSchema, 'params'),
  productController.deleteProduct
);

module.exports = router;
