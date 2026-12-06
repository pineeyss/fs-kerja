const Joi = require('joi');

const createStockCountSchema = Joi.object({
  product_id: Joi.string().uuid().required(),
  warehouse_id: Joi.string().uuid().required(),
  qty_physical: Joi.number().integer().min(0).required(),
  note: Joi.string().trim().allow('', null).optional(),
});

module.exports = {
  createStockCountSchema,
};
