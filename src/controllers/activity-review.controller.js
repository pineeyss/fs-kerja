const activityReviewService = require('../services/activity-review.service');

const getPendingActivityReviews = async (req, res, next) => {
  try {
    const result =
      await activityReviewService.getPendingActivityReviews();

    return res.status(200).json({
      success: true,
      message: 'Daftar aktivitas yang menunggu review berhasil didapatkan',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const updateActivityReview = async (req, res, next) => {
  try {
    const reviewerId = req.user.id;
    const { id } = req.params;
    const { status, review_note } = req.body;

    const result = await activityReviewService.updateActivityReview(
      id,
      reviewerId,
      { status, review_note }
    );

    return res.status(200).json({
      success: true,
      message: status === 'diterima'
        ? 'Aktivitas berhasil diterima'
        : 'Aktivitas berhasil ditolak',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPendingActivityReviews,
  updateActivityReview,
};
