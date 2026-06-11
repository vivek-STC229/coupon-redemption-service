import mongoose from 'mongoose';

const userRedeemCounterSchema = new mongoose.Schema(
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

    redeemedCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

userRedeemCounterSchema.index(
  {
    userId: 1,
    couponId: 1,
  },
  {
    unique: true,
    name: 'idx_user_coupon_counter',
  }
);

export const UserCouponCounter = mongoose.model(
  'UserCouponCounter',
  userRedeemCounterSchema
);