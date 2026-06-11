import mongoose from 'mongoose';

const couponRedemptionSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
    },
    couponId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Coupon',
      required: true,
    },
    orderId: {
      type: String,
      required: true,
    },
    orderAmount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    discountAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    amountAfterDiscount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['REDEEMED', 'REVERTED'],
      required: true,
      default: 'REDEEMED',
    },
    redeemedAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: 'couponredemptions',
  }
);

// ── Indexes ──────────────────────────────────────────────────────────────────
// Idempotency gate — prevents duplicate redemption for same (user, coupon, order)
couponRedemptionSchema.index(
  { userId: 1, couponId: 1, orderId: 1, status: 1 },
  { unique: true, name: 'idx_idem_unique', sparse: true }
);

// Fast per-coupon redemption count query for perUserLimit check
couponRedemptionSchema.index({ couponId: 1 }, { name: 'idx_coupon_lookup' });

// Support queries — find all redemptions by user
couponRedemptionSchema.index({ userId: 1 }, { name: 'idx_user_lookup' });

export const CouponRedemption = mongoose.model('CouponRedemption', couponRedemptionSchema);