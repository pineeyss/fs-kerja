const dashboardService = require('../services/dashboard.service');

const getDashboard = async (req, res, next) => {
  try {
    const dashboard = await dashboardService.getDashboard();

    return res.status(200).json({
      success: true,
      message: 'Data dashboard berhasil didapatkan',
      data: dashboard,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getDashboard,
};
