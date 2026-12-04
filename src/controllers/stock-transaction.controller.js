
const stockTransactionService = require('../services/stock-transaction.service');

const createStockTransaction = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { message, items } = req.body;

    const result = await stockTransactionService.createStockTransaction(
      userId,
      { message, items }
    );

    return res.status(201).json({
      success: true,
      message: 'Transaksi stok berhasil dibuat',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getStockTransactions = async (req, res, next) => {
  try {
    const { id: userId, role } = req.user;

    const result = await stockTransactionService.getStockTransactions(
      userId,
      role
    );

    return res.status(200).json({
      success: true,
      message: 'Riwayat transaksi stok berhasil didapatkan',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createStockTransaction,
  getStockTransactions,
};
