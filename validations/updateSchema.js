import Joi from 'joi';

export const updateCouponSchema = Joi.object({
  description: Joi.string(),

  discountValue: Joi.number().positive(),

  minOrderAmount: Joi.number().min(0),

  maxDiscountAmount: Joi.number().min(0),

  perUserLimit: Joi.number().integer().min(1),

  usageLimit: Joi.number().integer().min(1),

  expiryDate: Joi.date().greater('now'),

  isActive: Joi.boolean(),

  __v: Joi.number().integer().required(),
})
.min(1);