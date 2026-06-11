import mongoose from 'mongoose';

const couponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
    },

    description: {
      type: String,
      maxlength: 255,
    },

    discountType: {
      type: String,
      enum: ['percentage', 'fixed'],
      required: true,
    },

    discountValue: {
      type: Number,
      required: true,
      min: 0,
    },

    minOrderAmount: {
      type: Number,
      required: true,
      min: 0,
    },

    maxDiscountAmount: {
      type: Number,
      min: 0,
    },

    perUserLimit: {
      type: Number,
      required: true,
      min: 1,
    },

    usageLimit: {
      type: Number,
      required: true,
      min: 1,
    },

    usedCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    expiryDate: {
      type: Date,
      required: true,
    },

    isActive: {
      type: Boolean,
      required: true,
    },

    createdBy: {
      type: String,
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: true,
  },
  {
    optimisticConcurrency: true,
  }
);

export const Coupon = mongoose.model('Coupon', couponSchema);
