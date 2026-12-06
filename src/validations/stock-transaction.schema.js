const Joi = require('joi');

// Schema untuk setiap item di dalam transaksi
const stockTransactionItemSchema = Joi.object({
  // Tipe aktivitas yang diperbolehkan dari input user.
  // stok_fisik tidak diizinkan karena proses stock count punya endpoint tersendiri.
  activity_type: Joi.string()
    .valid('masuk', 'keluar', 'pindah', 'penyesuaian')
    .required()
    .messages({
      'any.only': 'Tipe aktivitas harus salah satu dari: masuk, keluar, pindah, penyesuaian',
      'any.required': 'Tipe aktivitas wajib diisi',
    }),

  product_id: Joi.string().uuid().required().messages({
    'string.guid': 'product_id harus berupa UUID yang valid',
    'string.empty': 'product_id tidak boleh kosong',
    'any.required': 'product_id wajib diisi',
  }),

  // warehouse_id = gudang asal (untuk pindah), atau gudang tunggal (untuk masuk/keluar/penyesuaian)
  warehouse_id: Joi.string().uuid().required().messages({
    'string.guid': 'warehouse_id harus berupa UUID yang valid',
    'string.empty': 'warehouse_id tidak boleh kosong',
    'any.required': 'warehouse_id wajib diisi',
  }),

  // Hanya boleh diisi untuk activity_type = 'pindah'; dilarang untuk tipe lain
  target_warehouse_id: Joi.string()
    .uuid()
    .when('activity_type', {
      is: 'pindah',
      then: Joi.required().messages({
        'string.guid': 'target_warehouse_id harus berupa UUID yang valid',
        'string.empty': 'target_warehouse_id tidak boleh kosong',
        'any.required': 'target_warehouse_id wajib diisi untuk aktivitas pindah',
      }),
      otherwise: Joi.forbidden().messages({
        'any.unknown': 'target_warehouse_id hanya boleh diisi untuk aktivitas pindah',
      }),
    }),

  // Untuk masuk/keluar/pindah: jumlah delta (selisih).
  // Untuk penyesuaian: stok target absolut yang baru.
  quantity: Joi.number().integer().min(0).required().messages({
    'number.base': 'Jumlah harus berupa angka',
    'number.integer': 'Jumlah harus berupa bilangan bulat',
    'number.min': 'Jumlah tidak boleh negatif',
    'any.required': 'Jumlah wajib diisi',
  }),

  // Wajib diisi hanya untuk activity_type = 'penyesuaian'
  reason: Joi.string()
    .trim()
    .when('activity_type', {
      is: 'penyesuaian',
      then: Joi.required().messages({
        'string.empty': 'Alasan tidak boleh kosong untuk aktivitas penyesuaian',
        'any.required': 'Alasan wajib diisi untuk aktivitas penyesuaian',
      }),
      otherwise: Joi.optional().allow('', null),
    }),
});

const createStockTransactionSchema = Joi.object({
  message: Joi.string().trim().allow('', null).optional(),

  items: Joi.array()
    .items(stockTransactionItemSchema)
    .min(1)
    .required()
    .messages({
      'array.base': 'Items harus berupa array',
      'array.min': 'Harus ada minimal satu item transaksi',
      'any.required': 'Items wajib diisi',
    }),
});

module.exports = {
  createStockTransactionSchema,
};
