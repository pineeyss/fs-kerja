const express = require('express');
const activityReviewController = require('../controllers/activity-review.controller');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const {
  updateActivityReviewSchema,
} = require('../validations/activity-review.schema');

const router = express.Router();

router.get(
  '/',
  authenticate,
  authorize('spv'),
  activityReviewController.getPendingActivityReviews
);

router.patch(
  '/:id',
  authenticate,
  authorize('spv'),
  validate(updateActivityReviewSchema),
  activityReviewController.updateActivityReview
);

module.exports = router;
