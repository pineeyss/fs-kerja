const Joi = require('joi');

const createProductSchema = Joi.object({
  code: Joi.string().trim().required().messages({
    'string.empty': 'Kode produk tidak boleh kosong',
    'any.required': 'Kode produk wajib diisi',
  }),
  name: Joi.string().trim().required().messages({
    'string.empty': 'Nama produk tidak boleh kosong',
    'any.required': 'Nama produk wajib diisi',
  }),
  category: Joi.string().trim().required().messages({
    'string.empty': 'Kategori produk tidak boleh kosong',
    'any.required': 'Kategori produk wajib diisi',
  }),
  image_url: Joi.string().uri().allow(null, '').optional(),
  min_stock: Joi.number().integer().min(0).default(0),
});

const productIdParamSchema = Joi.object({
  id: Joi.string().uuid().required().messages({
    'string.guid': 'ID produk harus berupa format UUID yang valid',
    'string.empty': 'ID produk tidak boleh kosong',
    'any.required': 'ID produk wajib diisi',
  }),
});

const updateProductSchema = Joi.object({
  code: Joi.string().trim().messages({
    'string.empty': 'Kode produk tidak boleh kosong',
  }),
  name: Joi.string().trim().messages({
    'string.empty': 'Nama produk tidak boleh kosong',
  }),
  category: Joi.string().trim().messages({
    'string.empty': 'Kategori produk tidak boleh kosong',
  }),
  image_url: Joi.string().uri().allow(null, '').optional(),
  min_stock: Joi.number().integer().min(0),
})
  .min(1)
  .messages({
    'object.min': 'Setidaknya satu field harus diisi untuk memperbarui produk',
  });

module.exports = {
  createProductSchema,
  productIdParamSchema,
  updateProductSchema,
};
