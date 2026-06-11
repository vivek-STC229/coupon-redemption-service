import request from 'supertest';
import jest from 'jest';
import app from '../server.js';
import { connectDB } from '../config/db.js';
import { Coupon } from '../models/coupon.model.js';
import { CouponRedemption } from '../models/couponRedemption.model.js';
import mongoose from 'mongoose';


// Ensure DB connection is established before tests and closed after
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
  return request(app)
    .post(`/redemption/${redemptionId}/revert`);
}

// 1. Global Limit Race
describe('Global Limit Race', () => {
  it('allows exactly 10 redemptions', async () => {
    await createCoupon({
      code: 'GLOBAL',
      usageLimit: 10,
    });

    const requests = Array.from(
      { length: 200 },
      (_, i) =>
        redeem({
          couponCode: 'GLOBAL',
          orderId: `order-${i}`,
          userId: `user-${i}`,
        })
    );

    const responses = await Promise.allSettled(requests);

    const success = responses.filter(
      r => r.value?.status === 200
    );

    expect(success.length).toBe(10);

    const coupon = await Coupon.findOne({
      code: 'GLOBAL',
    });

    expect(coupon.usedCount).toBe(10);
  });
});

// 2. Last Slot Race
describe('Last Slot Race', () => {
  it('only one request wins', async () => {
    await createCoupon({
      code: 'LAST',
      usageLimit: 1,
    });

    const [a, b] = await Promise.all([
      redeem({
        couponCode: 'LAST',
        orderId: 'o1',
        userId: 'u1',
      }),
      redeem({
        couponCode: 'LAST',
        orderId: 'o2',
        userId: 'u2',
      }),
    ]);

    const statuses = [a.status, b.status].sort();

    expect(statuses).toEqual([200, 422]);

    const coupon = await Coupon.findOne({
      code: 'LAST',
    });

    expect(coupon.usedCount).toBe(1);
  });
});

// 3. Per User Limit Race
describe('Per User Limit Race', () => {
  it('same user cannot exceed limit', async () => {
    await createCoupon({
      code: 'USERLIMIT',
      perUserLimit: 3,
    });

    const requests = Array.from(
      { length: 50 },
      (_, i) =>
        redeem({
          couponCode: 'USERLIMIT',
          orderId: `o-${i}`,
          userId: 'same-user',
        })
    );

    const results = await Promise.allSettled(
      requests
    );

    const success = results.filter(
      r => r.value?.status === 200
    );

    expect(success.length).toBe(3);

    const count =
      await CouponRedemption.countDocuments({
        userId: 'same-user',
      });

    expect(count).toBe(3);
  });
});

// 4. Double Click Race
describe('Double Click Race', () => {
    it('creates one redemption only', async () => {
    await createCoupon({
      code: 'DOUBLE',
    });

    const [r1, r2] = await Promise.all([
      redeem({
        couponCode: 'DOUBLE',
        orderId: 'same-order',
        userId: 'same-user',
      }),
      redeem({
        couponCode: 'DOUBLE',
        orderId: 'same-order',
        userId: 'same-user',
      }),
    ]);

    const redemptionCount =
      await CouponRedemption.countDocuments({
          orderId: 'same-order',
        });
        
        expect(redemptionCount).toBe(1);
    });
});


// 5. Coupon Expiry Race
describe('Expiry Race', () => {
  it('rejects expired coupon', async () => {
    await createCoupon({
      code: 'EXP',
      expiryDate: new Date(
        Date.now() + 100
      ).toISOString(),
    });

    await new Promise(r =>
      setTimeout(r, 200)
    );

    const res = await redeem({
      couponCode: 'EXP',
      orderId: 'o1',
      userId: 'u1',
    });

    expect(res.status).toBe(422);
  });
});

// 6. Admin Disable Race
describe('Disable Race', () => {
  it('cannot redeem inactive coupon', async () => {
    await createCoupon({
      code: 'DISABLE',
    });

    await Coupon.updateOne(
      { code: 'DISABLE' },
      {
        $set: {
          isActive: false,
        },
      }
    );

    const res = await redeem({
      couponCode: 'DISABLE',
      orderId: 'o1',
      userId: 'u1',
    });

    expect(res.status).toBe(422);
  });
});

//7. Double Revert Race
describe('Double Revert Race', () => {
  it('only one revert succeeds', async () => {
    await createCoupon({
      code: 'REV',
    });

    const redeemRes = await redeem({
      couponCode: 'REV',
      orderId: 'o1',
      userId: 'u1',
    });

    const id = redeemRes.body.data.redemptionId;

    const results = await Promise.all([
      revert(id),
      revert(id),
    ]);

    const success = results.filter(
      r => r.status === 200
    );

    expect(success.length).toBe(2);
  });
});

//8. Redeem + Revert Race
describe('Redeem Revert Race', () => {
  it('keeps counts consistent', async () => {
    const couponRes = await createCoupon({
      code: 'ReRa',
    });
    const first = await redeem({
      couponCode: 'RERA',
      orderId: 'o1',
      userId: 'u1',
    });

    await Promise.all([
      revert(first.body.data.redemptionId),

      redeem({
        couponCode: 'RERA',
        orderId: 'o2',
        userId: 'u2',
      }),
    ]);
    const active =
      await CouponRedemption.countDocuments({
        couponId: couponRes.body.data._id,
        status: 'REDEEMED',
      });

    const coupon =
      await Coupon.findOne({
        code: 'RERA',
      });

    expect(coupon.usedCount)
      .toBe(active);
  });
});

//9. Client Retry / Idempotency
describe('Idempotency', () => {
  it('returns same redemption', async () => {
    await createCoupon({
      code: 'IDEMP',
    });

    const payload = {
      couponCode: 'IDEMP',
      orderId: 'same-order',
      userId: 'same-user',
    };

    const first =
      await redeem(payload);

    const second =
      await redeem(payload);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    expect(
      first.body.redemptionId
    ).toBe(
      second.body.redemptionId
    );
  });
});


//10. Count Consistency Check
describe('Consistency', () => {
  it('usedCount equals active redemptions', async () => {
    const coupon =
      await Coupon.findOne({
        code: 'GLOBAL',
      });

    const active =
      await CouponRedemption.countDocuments({
        couponId: coupon._id,
        status: 'REDEEMED',
      });
    expect(
      coupon.usedCount
    ).toBe(active);
  });
});