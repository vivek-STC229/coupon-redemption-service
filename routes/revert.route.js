import express from 'express';
import { revertRedemption } from '../controllers/revert.controller.js';
import { validate } from '../middleware/validation.middleware.js';
import { revertRedemptionSchema } from '../validations/createCouponSchema.js';

const router = express.Router();

router.post('/:id/revert', validate({ params: revertRedemptionSchema }), revertRedemption);

export default router;
