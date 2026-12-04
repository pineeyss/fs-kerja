
const Joi = require('joi');

const askAISchema = Joi.object({
  question: Joi.string()
    .trim()
    .min(3)
    .max(1000)
    .required()
    .messages({
      'string.empty': 'Pertanyaan tidak boleh kosong',
      'string.min': 'Pertanyaan minimal 3 karakter',
      'string.max': 'Pertanyaan maksimal 1000 karakter',
      'any.required': 'Pertanyaan wajib diisi',
    }),
});

module.exports = {
  askAISchema,
};
