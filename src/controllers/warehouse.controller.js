const warehouseService = require('../services/warehouse.service');

const getWarehouses = async (req, res, next) => {
  try {
    const warehouses = await warehouseService.getWarehouses();

    return res.status(200).json({
      success: true,
      message: 'Data gudang berhasil didapatkan',
      data: warehouses,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getWarehouses,
};
