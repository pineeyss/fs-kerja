const reportService = require('../services/report.service');

const getStockSummary = async (req, res, next) => {
  try {
    const data = await reportService.getStockSummary({
      days: req.query.days,
      warehouse_id: req.query.warehouse_id,
      category: req.query.category,
    });

    res.json({
      success: true,
      message: 'Laporan stok berhasil didapatkan',
      data,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { getStockSummary };
