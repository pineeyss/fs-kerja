const express = require('express');
const notificationController = require('../controllers/notification.controller');
const authenticate = require('../middlewares/authenticate');

const router = express.Router();

router.get('/', authenticate, notificationController.getNotifications);
router.patch('/read-all', authenticate, notificationController.markAllNotificationsAsRead);
router.patch('/:id/read', authenticate, notificationController.markNotificationAsRead);

module.exports = router;
