import axios from 'axios';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';

const randomCouponCode = () => `JESTCONCUR_${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
const randomUserId = () => `user_${Math.random().toString(36).substring(2, 12)}`;
const randomOrderId = (prefix = 'ORD') => `${prefix}_${Math.random().toString(36).substring(2, 10)}`;

const createCoupon = async (code) => {
  const response = await axios.post(
    `${BASE_URL}/coupons`,
    {
      code,
      description: 'Jest concurrency coupon',
      discountType: 'fixed',
      discountValue: 100,
      minOrderAmount: 500,
      perUserLimit: 100,
      usageLimit: 10,
      expiryDate: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
      isActive: true,
    },
    {
      headers: { 'x-user-id': randomUserId() },
      validateStatus: () => true,
    }
  );

  if (response.status !== 201 && response.status !== 409) {
    throw new Error(`Coupon creation failed: ${response.status} ${JSON.stringify(response.data)}`);
  }

  return response.data;
};

const fireSimultaneous = (count, { couponCode, userId, orderAmount = 1000 } = {}) => {
  const requests = Array.from({ length: count }, (_, i) => {
    return axios.post(
      `${BASE_URL}/redeem`,
      {
        couponCode,
        orderId: randomOrderId(`ORD_${i}`),
        orderAmount,
      },
      {
        headers: { 'x-user-id': userId ?? randomUserId() },
        validateStatus: () => true,
      }
    ).then((res) => ({
      status: res.status,
      data: res.data,
      orderId: `ORD_${i}`,
    }));
  });

  return Promise.all(requests);
};

describe('POST /redeem — concurrency', () => {
  const couponCode = randomCouponCode();

  beforeAll(async () => {
    await createCoupon(couponCode);
  }, 20000);

  test('200 concurrent redemption requests complete and succeed only until usageLimit is reached', async () => {
    const results = await fireSimultaneous(200, { couponCode });

    expect(results).toHaveLength(200);

    const successes = results.filter((r) => r.status === 200);
    const failures = results.filter((r) => r.status !== 200);

    expect(successes.length).toBe(10);
    expect(failures.length).toBe(190);

    failures.forEach((failure) => {
      expect(failure.status).toBe(400);
      expect(failure.data).toHaveProperty('error');
    });
  }, 30000);
});
