import express from 'express';
import { redeemCoupon } from '../controllers/redeem.controller.js';
import { validate } from '../middleware/validation.middleware.js';
import { redeemCouponSchema } from '../validations/createCouponSchema.js';

const router = express.Router();
router.post('/', validate({ body: redeemCouponSchema }), redeemCoupon);
export default router;