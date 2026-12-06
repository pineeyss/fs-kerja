const express = require('express');
const warehouseController = require('../controllers/warehouse.controller');
const authenticate = require('../middlewares/authenticate');

const router = express.Router();

router.get('/', authenticate, warehouseController.getWarehouses);

module.exports = router;
