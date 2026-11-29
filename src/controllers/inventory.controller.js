const inventoryService = require('../services/inventory.service');

const getInventory = async (req, res, next) => {
  try {
    const { product_id, warehouse_id } = req.query;

    const inventory = await inventoryService.getInventory({
      product_id,
      warehouse_id,
    });

    return res.status(200).json({
      success: true,
      message: 'Data inventaris berhasil didapatkan',
      data: inventory,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getInventory,
};
