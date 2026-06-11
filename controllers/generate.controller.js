import { Coupon } from '../models/coupon.model.js';

export const generateCoupon = async (req, res) => {
  try {
    const coupon = await Coupon.create({
      ...req.body,
      createdBy: req.headers['x-user-id'],
    });

    return res.status(201).json({
      success: true,
      data: coupon,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        error: 'DUPLICATE_CODE',
        message: 'Coupon code already exists',
      });
    }

    return res.status(500).json({
      success: false,
      error: 'DB_ERROR',
      message: 'Coupon creation failed. Please try again.',
    });
  }
};

