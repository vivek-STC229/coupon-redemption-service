import { Coupon } from '../models/coupon.model.js';
export const getCoupon = async (req, res) => {
    try {
        const { code } = req.params;
        const coupon = await Coupon.findOne({ code });
        return res.status(200).json({
            success: true,
            data: coupon,
        });
    } catch (error) {
    console.error('Get Coupon Error:', error);
    return res.status(500).json({
      success: false,
      error: 'DB_ERROR',
      message: 'Failed to retrieve coupon. Please try again.',
    });
}
}