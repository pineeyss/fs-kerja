const Joi = require('joi');

const updateActivityReviewSchema = Joi.object({
  status: Joi.string()
    .valid('diterima', 'ditolak')
    .required()
    .messages({
      'any.only': 'Status review harus diterima atau ditolak',
      'any.required': 'Status review wajib diisi',
    }),

  review_note: Joi.string()
    .trim()
    .when('status', {
      is: 'ditolak',
      then: Joi.string().required().messages({
        'string.empty': 'Catatan wajib diisi jika aktivitas ditolak',
        'any.required': 'Catatan wajib diisi jika aktivitas ditolak',
      }),
      otherwise: Joi.string().allow('', null).optional(),
    }),
});

module.exports = {
  updateActivityReviewSchema,
};
