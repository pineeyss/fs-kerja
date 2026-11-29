const stockCountReviewService = require('../services/stock-count-review.service');

const getDiscrepancies = async (req, res, next) => {
  try {
    const discrepancies = await stockCountReviewService.getDiscrepancies(
      req.user
    );

    return res.status(200).json({
      success: true,
      message: 'Data selisih Stock Opname berhasil diambil',
      data: discrepancies,
    });
  } catch (error) {
    next(error);
  }
};

const recountStockCount = async (req, res, next) => {
  try {
    const result = await stockCountReviewService.recountStockCount(
      req.params.id,
      req.user.id,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: 'Pemeriksaan ulang berhasil dikirim untuk validasi SPV',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const validateStockCount = async (req, res, next) => {
  try {
    const result = await stockCountReviewService.validateStockCount(
      req.params.id,
      req.user.id,
      req.body
    );

    return res.status(200).json({
      success: true,
      message: 'Hasil Stock Opname berhasil divalidasi',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDiscrepancies,
  recountStockCount,
  validateStockCount,
};
