const stockCountService = require('../services/stock-count.service');

const createStockCount = async (req, res, next) => {
  try {
    const stockCount = await stockCountService.createStockCount(
      req.user.id,
      req.body
    );

    return res.status(201).json({
      success: true,
      message: 'Stock Opname berhasil dicatat',
      data: stockCount,
    });
  } catch (error) {
    next(error);
  }
};

const getStockCounts = async (req, res, next) => {
  try {
    const stockCounts = await stockCountService.getStockCounts(req.user);

    return res.status(200).json({
      success: true,
      message: 'Riwayat Stock Opname berhasil diambil',
      data: stockCounts,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createStockCount,
  getStockCounts,
};
