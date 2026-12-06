const express = require('express');
const inventoryController = require('../controllers/inventory.controller');
const authenticate = require('../middlewares/authenticate');

const router = express.Router();

router.get('/', authenticate, inventoryController.getInventory);

module.exports = router;
