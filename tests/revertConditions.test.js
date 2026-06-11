import request from 'supertest';
import app from '../server.js';
import { connectDB } from '../config/db.js';
import { Coupon } from '../models/coupon.model.js';
import { CouponRedemption } from '../models/couponRedemption.model.js';
import mongoose from 'mongoose';

beforeAll(async () => {
  await connectDB();
  await mongoose.connection.dropDatabase();
});

afterAll(async () => {
  await mongoose.disconnect();
});

async function createCoupon(overrides = {}) {
  return request(app)
    .post('/coupons')
    .set('x-user-id', 'admin')
    .send({
      code: 'TEST',
      description: 'request 2',
      discountType: 'fixed',
      discountValue: 100,
      minOrderAmount: 1200,
      perUserLimit: 100,
      usageLimit: 100,
      expiryDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      isActive: true,
      ...overrides,
    });
}

function redeem({ couponCode, orderId, userId, orderAmount = 1500 }) {
  return request(app)
    .post('/redeem')
    .set('x-user-id', userId)
    .send({
      couponCode,
      orderId,
      orderAmount,
    });
}

function revert(redemptionId) {
  return request(app).post(`/redemption/${redemptionId}/revert`);
}

describe('Revert Conditions', () => {
  it('only one revert succeeds', async () => {
    await createCoupon({
      code: 'REV',
    });

    const redeemRes = await redeem({
      couponCode: 'REV',
      orderId: 'o1',
      userId: 'u1',
    });

    const id = redeemRes.body.redemptionId;

    const results = await Promise.all([
      revert(id),
      revert(id),
    ]);

    const success = results.filter(
      (r) => r.status === 200
    );

    expect(success.length).toBe(1);
  });

  it('keeps counts consistent', async () => {
    await createCoupon({
      code: 'RERA',
    });

    const first = await redeem({
      couponCode: 'RERA',
      orderId: 'o1',
      userId: 'u1',
    });

    await Promise.all([
      revert(first.body.redemptionId),
      redeem({
        couponCode: 'RERA',
        orderId: 'o2',
        userId: 'u2',
      }),
    ]);

    const active = await CouponRedemption.countDocuments({
      status: 'REDEEMED',
    });

    const coupon = await Coupon.findOne({
      code: 'RERA',
    });

    expect(coupon.usedCount).toBe(active);
  });
});
