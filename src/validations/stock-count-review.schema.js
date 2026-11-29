const Joi = require('joi');

const recountStockCountSchema = Joi.object({
  qty_recount: Joi.number()
    .integer()
    .min(0)
    .required()
    .messages({
      'number.base': 'Jumlah stok harus berupa angka',
      'number.integer': 'Jumlah stok harus bilangan bulat',
      'number.min': 'Jumlah stok tidak boleh negatif',
      'any.required': 'Jumlah stok hasil pemeriksaan ulang wajib diisi',
    }),

  note: Joi.string()
    .trim()
    .allow('', null)
    .optional(),
});

const validateStockCountSchema = Joi.object({
  status: Joi.string()
    .valid('selesai')
    .required()
    .messages({
      'any.only': 'Status validasi harus selesai',
      'any.required': 'Status validasi wajib diisi',
    }),

  note: Joi.string()
    .trim()
    .allow('', null)
    .optional(),
});

module.exports = {
  recountStockCountSchema,
  validateStockCountSchema,
};
