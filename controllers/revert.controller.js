import mongoose from 'mongoose';
import { Coupon } from '../models/coupon.model.js';
import { CouponRedemption } from '../models/couponRedemption.model.js';
import { AppError } from '../utils/errors.js';

const revertRedemption = async (req, res, next) => {
  try {
    const redemptionId = req.params.id; // already validated as 24-char hex by Joi

    // Step 2 — Fetch record
    const redemption = await CouponRedemption.findById(redemptionId).lean();
    if (!redemption) {
      return next(new AppError('Redemption record not found', 404, 'REDEMPTION_NOT_FOUND'));
    }

    // Step 3 — Idempotency: already reverted
    if (redemption.status === 'REVERTED') {
      return res.status(200).json({
        success: true,
        data: {
          redemptionId: redemption._id,
          status: 'REVERTED',
          updatedAt: redemption.updatedAt,
        },
      });
    }
    let revertedRecord;

      try {
        const txNow = new Date();

        const updated = await CouponRedemption.findOneAndUpdate(
          { _id: redemptionId, status: 'REDEEMED' },
          { $set: { status: 'REVERTED', updatedAt: txNow } },
          { new: true }
        ).lean();

        if (!updated) {
          // Concurrent revert already won — idempotent path.
          // Another request changed this redemption from REDEEMED -> REVERTED first,
          // so we re-read the now-current record and return it instead of failing.
          const concurrent = await CouponRedemption.findById(redemptionId).lean();
          revertedRecord = concurrent;
        } else {

        revertedRecord = updated;

        // Step 6 — Atomic conditional decrement on coupons (guard against underflow)
        const coupon = await Coupon.findOneAndUpdate(
          { _id: redemption.couponId, usedCount: { $gt: 0 } },
          { $inc: { usedCount: -1 }, $set: { updatedAt: txNow } },
          { new: true }
        ).lean();

        if (!coupon) {
          // usedCount was already 0 OR coupon missing
          const couponExists = await Coupon.exists({ _id: redemption.couponId });
          if (!couponExists) {
            // DATA_INTEGRITY_ERROR — abort and alert
            console.error(
              `[DATA_INTEGRITY_ERROR] Coupon ${redemption.couponId} not found during revert of redemption ${redemptionId}. Manual investigation required.`
            );
            throw new AppError(
              'Data integrity error — coupon not found during revert. Incident logged.',
              500,
              'DATA_INTEGRITY_ERROR'
            );
          }
          // usedCount was already 0 — log anomaly, allow revert to proceed
          console.warn(
            `[ANOMALY] usedCount already 0 for coupon ${redemption.couponId} during revert ${redemptionId}. Decrement skipped.`
          );
        }

        } // end else
      } catch (err) {

        // Revert couponRedemption status back to REDEEMED if it was updated
        if (revertedRecord) {
          await CouponRedemption.findOneAndUpdate(
            { _id: redemptionId, status: 'REVERTED' },
            { $set: { status: 'REDEEMED', updatedAt: new Date() } }
          );
          // Revert the usedCount decrement if it was applied
          await Coupon.findOneAndUpdate(
            { _id: redemption.couponId },
            { $inc: { usedCount: 1 }, $set: { updatedAt: new Date() } }
          );
        }

        throw err;
      }

    // Step 8 — respond
    return res.status(200).json({
      success: true,
      data: {
        redemptionId: revertedRecord._id,
        status: 'REVERTED',
        updatedAt: revertedRecord.updatedAt,
      },
    });
  } catch (err) {
    if (err instanceof AppError) return next(err);
    console.error('[revertRedemption] unexpected error:', err);
    return next(new AppError('Service temporarily unavailable', 503, 'SERVICE_UNAVAILABLE'));
  }
};

export { revertRedemption };