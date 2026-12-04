const notificationService = require('../services/notification.service');

const getNotifications = async (req, res, next) => {
  try {
    const result = await notificationService.getNotifications(
      req.user.id,
      req.query
    );

    return res.status(200).json({
      success: true,
      message: 'Daftar notifikasi berhasil didapatkan',
      data: result.data,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
};

const markNotificationAsRead = async (req, res, next) => {
  try {
    const result = await notificationService.markNotificationAsRead(
      req.params.id,
      req.user.id
    );

    return res.status(200).json({
      success: true,
      message: 'Notifikasi berhasil ditandai sudah dibaca',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const markAllNotificationsAsRead = async (req, res, next) => {
  try {
    const result = await notificationService.markAllNotificationsAsRead(
      req.user.id
    );

    return res.status(200).json({
      success: true,
      message: 'Semua notifikasi berhasil ditandai sudah dibaca',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
