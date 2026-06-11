// controllers/redeem.controller.js

import mongoose from 'mongoose';
import { Coupon } from '../models/coupon.model.js';
import { CouponRedemption } from '../models/couponRedemption.model.js';
import { UserCouponCounter } from '../models/redeemCounter.js';
import { AppError } from '../utils/errors.js';
import { calculateDiscount } from '../utils/discount.js';

const incrementUserCouponCounter = async (userId, couponId, perUserLimit) => {
  try {
    return await UserCouponCounter.findOneAndUpdate(
      {
        userId,
        couponId,
        redeemedCount: { $lt: perUserLimit },
      },
      {
        $inc: { redeemedCount: 1 },
      },
      {
        new: true,
        upsert: true,
      }
    );    
  } catch (err) {
    if (err.code !== 11000) throw err;

    const existingCounter = await UserCouponCounter.findOne({ userId, couponId });

    if (!existingCounter) {
      throw err;
    }

    if (existingCounter.redeemedCount >= perUserLimit) {
      return null;
    }

    return UserCouponCounter.findOneAndUpdate(
      {
        userId,
        couponId,
        redeemedCount: { $lt: perUserLimit },
      },
      {
        $inc: { redeemedCount: 1 },
      },
      {
        new: true,
      }
    );
  }
};

const redeemCoupon = async (req, res, next) => {
  const { couponCode, orderId, orderAmount } = req.body;
  const userId = req.headers['x-user-id'];
  const normalisedCode = couponCode.trim().toUpperCase();

  // ── PRE-CHECKS (fast-fail, outside transaction) ───────────────────────────

  const coupon = await Coupon.findOne({ code: normalisedCode }).lean();
  if (!coupon)
    return next(new AppError('Coupon not found', 404, 'COUPON_NOT_FOUND'));

  const now = new Date();

  if (!coupon.isActive)
    return next(new AppError('Coupon is inactive', 422, 'COUPON_INACTIVE'));

  if (coupon.expiryDate <= now)
    return next(new AppError('Coupon has expired', 422, 'COUPON_EXPIRED'));

  if (coupon.usedCount >= coupon.usageLimit)
    return next(new AppError('Coupon usage limit has been reached', 422, 'USAGE_LIMIT_REACHED'));

  if (orderAmount < coupon.minOrderAmount)
    return next(new AppError(`Order amount must be at least ${coupon.minOrderAmount}`, 422, 'MIN_ORDER_NOT_MET'));

  // Enforce the per-user redemption cap for this coupon before proceeding.
  const counter = await incrementUserCouponCounter(
    userId,
    coupon._id,
    coupon.perUserLimit
  );

  if (!counter) {
    return next(
      new AppError(
        'You have reached the per-user redemption limit for this coupon',
        422,
        'PER_USER_LIMIT_REACHED'
      )
    );
  }

  // ── IDEMPOTENCY PRE-CHECK ─────────────────────────────────────────────────

  const existingRedemption = await CouponRedemption.findOne({
    userId,
    couponId: coupon._id,
    orderId,
    status: 'REDEEMED',
  }).lean();

  if (existingRedemption)
    return res.status(200).json({
      success: true,
      data: formatRedemptionResponse(existingRedemption, normalisedCode, coupon),
    });

  // ── DISCOUNT CALCULATION ──────────────────────────────────────────────────

  const { discountAmount, amountAfterDiscount } = calculateDiscount(coupon, orderAmount);

  // ── REDEEM LOGIC ───────────────────────────────────────────────────────────
  try {

    const txNow = new Date();

    // Atomic conditional increment — this is the correctness gate
    const updatedCoupon = await Coupon.findOneAndUpdate(
      {
        _id: coupon._id,
        isActive: true,
        expiryDate: { $gt: txNow },
        usedCount: { $lt: coupon.usageLimit },

      },
      {
        $inc: { usedCount: 1 },
        $set: { updatedAt: txNow },
      },
      {  new: true }
    );

    if (!updatedCoupon) {
      return next(new AppError('Coupon is no longer available', 422, 'COUPON_NO_LONGER_AVAILABLE'));
    }

    let redemptionDoc;

    try {
      const [inserted] = await CouponRedemption.create(
        [{
          userId,
          couponId: coupon._id,
          orderId,
          orderAmount,
          discountAmount,
          amountAfterDiscount,
          status: 'REDEEMED',
          redeemedAt: txNow,
        }],
      );
      redemptionDoc = inserted;
    } catch (insertErr) {
      
      // Revert the usedCount increment
      await Coupon.findByIdAndUpdate(coupon._id, {
        $inc: { usedCount: -1 },
        $set: { updatedAt: now },
      });

      // Duplicate key — concurrent request already inserted this record
      if (insertErr.code === 11000) {
        const concurrent = await CouponRedemption.findOne({
          userId,
          couponId: coupon._id,
          orderId,
          status: 'REDEEMED',
        }).lean();
        return res.status(200).json({
          success: true,
          data: formatRedemptionResponse(concurrent, normalisedCode, coupon),
        });
      }

      return next(new AppError('Failed to create redemption record', 500, 'REDEMPTION_CREATE_FAILED'));
    }


    return res.status(200).json({
      success: true,
      data: formatRedemptionResponse(redemptionDoc.toObject(), normalisedCode, coupon),
    });

  } catch (err) {

    if (err.errorCode) return next(err);
    console.log('⚠️ [redeemCoupon] Unexpected error:', err);
    return next(new AppError('Service temporarily unavailable', 503, 'SERVICE_UNAVAILABLE'));

  } 
};

const formatRedemptionResponse = (redemption, couponCode, coupon) => ({
  redemptionId:        redemption._id,
  couponCode,
  discountType:        coupon.discountType,
  discountValue:       coupon.discountValue,
  orderAmount:         redemption.orderAmount,
  discountAmount:      redemption.discountAmount,
  amountAfterDiscount: redemption.amountAfterDiscount,
  status:              redemption.status,
  redeemedAt:          redemption.redeemedAt,
});

export { redeemCoupon };