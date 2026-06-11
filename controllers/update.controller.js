import { Coupon } from '../models/coupon.model.js';
import { createCouponSchema } from '../validations/createCouponSchema.js';
import { validate } from '../middleware/validation.middleware.js';
export const updateCoupon = async (req, res) => {
  try {
    const { code } = req.params;

    // Step 1: Find existing coupon
    const existingCoupon = await Coupon.findOne({ code });

    
    if (!existingCoupon) {
      return res.status(404).json({
        success: false,
        error: 'COUPON_NOT_FOUND',
        message: 'Coupon not found',
      });
    }

    // Step 2: Merge current state + incoming updates
    const mergedCoupon = {
      ...existingCoupon.toObject(),
      ...req.body,
    };
    const { _id,usedCount,createdBy,createdAt,updatedAt,__v, ...mergedCouponWithoutId } = mergedCoupon;

    // Step 3: Validate final state
    const { error } = createCouponSchema.validate(mergedCouponWithoutId);

    if (error) {
      return res.status(400).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: error.details[0].message,
      });
    }
    
    // Step 4: Atomic update with optimistic concurrency
    const { __v: clientVersion, ...safeUpdates } = req.body;
    const updatedCoupon = await Coupon.findOneAndUpdate(
      {
        code,
        __v: clientVersion,
      },
      {
        $set: safeUpdates,
        $inc: { __v: 1 },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!updatedCoupon) {
      return res.status(409).json({
        success: false,
        error: 'CONCURRENT_MODIFICATION 123',
        message:
          'Coupon was modified by another request. Please retry.',
      });
    }

    return res.status(200).json({
      success: true,
      data: updatedCoupon,
    });
  } catch (error) {
    console.error('Update Error:', error);
    return res.status(500).json({
      success: false,
      error: 'DB_ERROR',
      message: 'Coupon update failed',
    });
  }
};

