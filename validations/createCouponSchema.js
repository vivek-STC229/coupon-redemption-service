import Joi from 'joi';

export const createCouponSchema = Joi.object({
  code: Joi.string()
    .trim()
    .pattern(/^\S+$/)
    .required()
    .messages({
      'string.empty': 'Coupon code is required',
      'string.pattern.base': 'Coupon code cannot contain spaces',
    }),

  description: Joi.string()
    .trim()
    .required(),

  discountType: Joi.string()
    .valid('percentage', 'fixed')
    .required(),

  discountValue: Joi.number()
    .positive()
    .required(),

  minOrderAmount: Joi.number()
    .min(0)
    .required(),

  maxDiscountAmount: Joi.number()
    .min(0)
    .optional(),

  perUserLimit: Joi.number()
    .integer()
    .min(1)
    .required(),

  usageLimit: Joi.number()
    .integer()
    .min(1)
    .required(),

  expiryDate: Joi.date()
    .greater('now')
    .required()
    .messages({
      'date.greater': 'expiryDate must be a future date',
    }),

  isActive: Joi.boolean()
    .required(),
})
.custom((value, helpers) => {
  // Percentage coupon rules
  if (value.discountType === 'percentage') {
    if (value.discountValue >= 100) {
      return helpers.message(
        'discountValue for percentage coupons must be less than 100'
      );
    }

    if (
      value.maxDiscountAmount === undefined ||
      value.maxDiscountAmount === null
    ) {
      return helpers.message(
        'maxDiscountAmount is required for percentage coupons'
      );
    }
  }

  // Fixed coupon rules
  if (value.discountType === 'fixed') {
    if (value.discountValue >= value.minOrderAmount) {
      return helpers.message(
        'discountValue must be smaller than minOrderAmount for fixed coupons'
      );
    }
    if (value.maxDiscountAmount != null) {
      return helpers.message(
        'maxDiscountAmount should not be provided for fixed coupons'
      );
    }
  }

  // General rule
  if (
    value.maxDiscountAmount != null &&
    value.minOrderAmount <= value.maxDiscountAmount
  ) {
    return helpers.message(
      'minOrderAmount must be greater than maxDiscountAmount'
    );
  }

  return value;
});

export const redeemCouponSchema = Joi.object({
  couponCode: Joi.string()
    .trim()
    .pattern(/^\S+$/)
    .required()
    .messages({
      'string.empty': 'Coupon code is required',
      'string.pattern.base': 'Coupon code cannot contain spaces',
    }),

  orderId: Joi.string()
    .trim()
    .required()
    .messages({
      'string.empty': 'Order ID is required',
    }),

  orderAmount: Joi.number()
    .positive()
    .required()
    .messages({
      'number.base': 'Order amount must be a number',
      'number.positive': 'Order amount must be greater than 0',
      'any.required': 'Order amount is required',
    }),
});

export const revertRedemptionSchema = Joi.object({
  id: Joi.string()
    .length(24)
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      'string.length': 'Redemption ID must be 24 characters',
      'string.pattern.base': 'Redemption ID must be a valid MongoDB ObjectId (hex string)',
      'any.required': 'Redemption ID is required',
    }),
});