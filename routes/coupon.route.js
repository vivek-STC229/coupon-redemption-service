import express from 'express';
import { generateCoupon } from '../controllers/generate.controller.js';
import { validate } from '../middleware/validation.middleware.js';
import { createCouponSchema } from '../validations/createCouponSchema.js';
import { updateCouponSchema } from '../validations/updateSchema.js';
import { updateCoupon } from '../controllers/update.controller.js';
import { getCoupon } from '../controllers/retrieve.controller.js'
const router = express.Router();

router.post('/', validate(createCouponSchema), generateCoupon);

router.patch('/:code', validate(updateCouponSchema), updateCoupon);

router.get('/:code', getCoupon);

export default router;