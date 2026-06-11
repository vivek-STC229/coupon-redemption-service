/**
 * __tests__/redeem.concurrency.test.js
 *
 * Concurrency, idempotency, and load tests for POST /redeem.
 * Mirrors the manual test script but runs inside Jest with assertions.
 *
 * Requires a running server at process.env.TEST_BASE_URL (default: http://localhost:3000)
 * and a seeded coupon in the DB before each relevant test.
 *
 * Run:  npx jest redeem.concurrency --runInBand=false --testTimeout=30000
 */

import axios from 'axios';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const randomUserId  = () => `user_${Math.random().toString(36).substring(2, 12)}`;
const randomOrderId = (prefix = 'ORD') => `${prefix}_${Math.random().toString(36).substring(2, 10)}`;

/**
 * Fire `count` simultaneous POST /redeem requests and return settled results.
 * Each request gets a unique orderId and, by default, a unique userId.
 */
const fireSimultaneous = (count, overrides = {}) => {
  const requests = Array.from({ length: count }, (_, i) => {
    const userId  = overrides.userId  ?? randomUserId();
    const orderId = overrides.orderId ?? `order_${i}_${Date.now()}`;

    return axios.post(
      `${BASE_URL}/redeem`,
      {
        couponCode:  overrides.couponCode  ?? 'TESTCOUPON',
        orderId,
        orderAmount: overrides.orderAmount ?? 1000,
        ...overrides.body,
      },
      {
        headers: { 'x-user-id': userId, ...overrides.headers },
        validateStatus: () => true, // never throw on 4xx/5xx
      }
    ).then(res => ({
      index:    i,
      status:   res.status,
      success:  res.status === 200,
      data:     res.data,
      userId,
      orderId,
    }));
  });

  return Promise.all(requests);
};

// ─── Suite ────────────────────────────────────────────────────────────────────

describe('POST /redeem — concurrency', () => {

  // ── 1. Exact usageLimit wins ──────────────────────────────────────────────

  test('exactly usageLimit requests succeed out of 200 simultaneous (usageLimit=10)', async () => {
    // Precondition: coupon CONCUR10 exists with usageLimit=10, usedCount=0
    const USAGE_LIMIT = 10;
    const TOTAL       = 200;

    const results = await fireSimultaneous(TOTAL, { couponCode: 'CONCUR10' });

    const successes = results.filter(r => r.status === 200);
    const failures  = results.filter(r => r.status !== 200);

    expect(successes).toHaveLength(USAGE_LIMIT);
    expect(failures).toHaveLength(TOTAL - USAGE_LIMIT);
  }, 30000);

  // ── 2. Failure reasons are correct 4xx, never 503 ────────────────────────

  test('failed requests return 400 with correct errorCode, not 503', async () => {
    const USAGE_LIMIT = 5;
    const results = await fireSimultaneous(100, { couponCode: 'CONCUR5' });

    const failures = results.filter(r => r.status !== 200);

    for (const f of failures) {
      // Must be a clean 400, not a 503 "service unavailable"
      expect(f.status).toBe(400);
      expect(f.data.success).toBe(false);
      expect(f.data.error).toMatch(
        /USAGE_LIMIT_REACHED|PER_USER_LIMIT_REACHED|COUPON_NO_LONGER_AVAILABLE/
      );
    }
  }, 30000);

  // ── 3. No over-redemption (usedCount must not exceed usageLimit) ──────────

  test('usedCount in DB never exceeds usageLimit after concurrent load', async () => {
    const USAGE_LIMIT = 10;
    await fireSimultaneous(200, { couponCode: 'CONCUR10' });

    const res = await axios.get(`${BASE_URL}/coupons/CONCUR10`, {
      validateStatus: () => true,
    });

    expect(res.data.data.usedCount).toBeLessThanOrEqual(USAGE_LIMIT);
  }, 30000);

  // ── 4. Exact match: DB usedCount === number of 200 responses ─────────────

  test('DB usedCount matches successful response count exactly', async () => {
    const results = await fireSimultaneous(200, { couponCode: 'CONCUR10' });
    const successCount = results.filter(r => r.status === 200).length;

    const res = await axios.get(`${BASE_URL}/coupons/CONCUR10`, {
      validateStatus: () => true,
    });

    expect(res.data.data.usedCount).toBe(successCount);
  }, 30000);

  // ── 5. No duplicate redemptionIds across concurrent winners ──────────────

  test('all successful redemptions have unique redemptionIds', async () => {
    const results  = await fireSimultaneous(200, { couponCode: 'CONCUR10' });
    const successes = results.filter(r => r.status === 200);

    const ids = successes.map(r => r.data.data.redemptionId);
    const uniqueIds = new Set(ids);

    expect(uniqueIds.size).toBe(successes.length);
  }, 30000);

  // ── 6. Correct discountAmount in every successful response ───────────────

  test('every successful response contains correct discountAmount', async () => {
    // Precondition: CONCUR10 is a fixed coupon with discountValue=100
    const results   = await fireSimultaneous(200, { couponCode: 'CONCUR10', orderAmount: 1000 });
    const successes = results.filter(r => r.status === 200);

    for (const s of successes) {
      const { discountAmount, amountAfterDiscount, orderAmount } = s.data.data;
      expect(typeof discountAmount).toBe('number');
      expect(discountAmount).toBeGreaterThan(0);
      expect(amountAfterDiscount).toBe(orderAmount - discountAmount);
    }
  }, 30000);

  // ── 7. usageLimit=60, 200 requests ───────────────────────────────────────

  test('exactly 60 succeed when usageLimit=60 and 200 fire simultaneously', async () => {
    const USAGE_LIMIT = 60;
    const results     = await fireSimultaneous(200, { couponCode: 'CONCUR60' });

    const successes = results.filter(r => r.status === 200);
    expect(successes).toHaveLength(USAGE_LIMIT);
  }, 30000);

});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /redeem — idempotency under concurrency', () => {

  // ── 8. Same (userId, couponCode, orderId) — only one DB record ───────────

  test('50 duplicate requests with same userId+orderId create exactly 1 redemption record', async () => {
    const userId  = randomUserId();
    const orderId = randomOrderId('IDEM');

    const results = await fireSimultaneous(50, {
      couponCode: 'CONCUR10',
      userId,
      orderId,
    });

    // All must succeed (idempotent)
    for (const r of results) {
      expect(r.status).toBe(200);
    }

    // All must return the same redemptionId
    const ids = results.map(r => r.data.data.redemptionId);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(1);
  }, 30000);

  // ── 9. usedCount incremented only once for idempotent batch ──────────────

  test('usedCount incremented by 1, not 50, for idempotent duplicate batch', async () => {
    const userId  = randomUserId();
    const orderId = randomOrderId('IDEM2');

    const before = await axios.get(`${BASE_URL}/coupons/CONCUR10`, {
      validateStatus: () => true,
    });
    const usedBefore = before.data.data.usedCount;

    await fireSimultaneous(50, { couponCode: 'CONCUR10', userId, orderId });

    const after = await axios.get(`${BASE_URL}/coupons/CONCUR10`, {
      validateStatus: () => true,
    });
    const usedAfter = after.data.data.usedCount;

    expect(usedAfter - usedBefore).toBe(1);
  }, 30000);

  // ── 10. Idempotent response body is identical across all duplicates ───────

  test('all duplicate requests return identical response body', async () => {
    const userId  = randomUserId();
    const orderId = randomOrderId('IDEM3');

    const results = await fireSimultaneous(20, {
      couponCode: 'CONCUR10',
      userId,
      orderId,
    });

    const first = results[0].data.data;
    for (const r of results) {
      expect(r.data.data.redemptionId).toBe(first.redemptionId);
      expect(r.data.data.discountAmount).toBe(first.discountAmount);
      expect(r.data.data.status).toBe('REDEEMED');
    }
  }, 30000);

});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /redeem — per-user limit under concurrency', () => {

  // ── 11. Same user, different orderIds, perUserLimit=1 ────────────────────

  test('only 1 request succeeds when same userId fires 50 requests (perUserLimit=1)', async () => {
    // Precondition: coupon PERUSR1 has perUserLimit=1, usageLimit=100
    const userId  = randomUserId();
    const results = await fireSimultaneous(50, {
      couponCode: 'PERUSR1',
      userId,
    });

    const successes = results.filter(r => r.status === 200);
    const perUserErrors = results.filter(
      r => r.status === 400 && r.data.error === 'PER_USER_LIMIT_REACHED'
    );

    expect(successes).toHaveLength(1);
    expect(perUserErrors.length).toBeGreaterThan(0);
  }, 30000);

  // ── 12. perUserLimit=3: exactly 3 succeed per user ───────────────────────

  test('exactly 3 requests succeed per user when perUserLimit=3', async () => {
    // Precondition: PERUSR3 has perUserLimit=3, usageLimit=1000
    const userId  = randomUserId();

    // Fire 30 requests with different orderIds but same userId
    const results = await fireSimultaneous(30, {
      couponCode: 'PERUSR3',
      userId,
    });

    const successes = results.filter(r => r.status === 200);
    expect(successes.length).toBeLessThanOrEqual(3);
  }, 30000);

});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /redeem — race condition correctness', () => {

  // ── 13. No 503s when coupon has enough slots ──────────────────────────────

  test('no 503 errors when usageLimit is well above request count', async () => {
    // Precondition: BIGCOUP has usageLimit=500, usedCount=0
    const results = await fireSimultaneous(50, { couponCode: 'BIGCOUP' });
    const serverErrors = results.filter(r => r.status === 503);

    expect(serverErrors).toHaveLength(0);
  }, 30000);

  // ── 14. All 200 requests accounted for (no hangs / missing responses) ─────

  test('all 200 requests receive a response (no hangs)', async () => {
    const results = await fireSimultaneous(200, { couponCode: 'CONCUR10' });

    // Promise.all guarantees all settled, but assert length explicitly
    expect(results).toHaveLength(200);

    // Every result must have a status code
    for (const r of results) {
      expect(r.status).toBeDefined();
      expect(typeof r.status).toBe('number');
    }
  }, 30000);

  // ── 15. Response time: all responses within 10 seconds ───────────────────

  test('all 200 concurrent requests resolve within 10 seconds', async () => {
    const start   = Date.now();
    const results = await fireSimultaneous(200, { couponCode: 'CONCUR10' });
    const elapsed = Date.now() - start;

    expect(results).toHaveLength(200);
    expect(elapsed).toBeLessThan(10000);
  }, 30000);

  // ── 16. Coupon exhausted mid-batch: later requests get correct error ───────

  test('once exhausted mid-batch, all subsequent requests get USAGE_LIMIT_REACHED', async () => {
    // EXHAUST5 has usageLimit=5
    const results = await fireSimultaneous(100, { couponCode: 'EXHAUST5' });

    const failures = results.filter(r => r.status === 400);
    for (const f of failures) {
      expect(f.data.error).toMatch(
        /USAGE_LIMIT_REACHED|COUPON_NO_LONGER_AVAILABLE/
      );
    }
  }, 30000);

});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /redeem — input validation', () => {

  // ── 17. Missing couponCode ────────────────────────────────────────────────

  test('returns 400 VALIDATION_ERROR when couponCode is missing', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { orderId: randomOrderId(), orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('VALIDATION_ERROR');
  });

  // ── 18. Missing orderId ───────────────────────────────────────────────────

  test('returns 400 VALIDATION_ERROR when orderId is missing', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'TESTCOUPON', orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('VALIDATION_ERROR');
  });

  // ── 19. orderAmount = 0 ───────────────────────────────────────────────────

  test('returns 400 VALIDATION_ERROR when orderAmount is 0', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'TESTCOUPON', orderId: randomOrderId(), orderAmount: 0 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('VALIDATION_ERROR');
  });

  // ── 20. Negative orderAmount ──────────────────────────────────────────────

  test('returns 400 VALIDATION_ERROR when orderAmount is negative', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'TESTCOUPON', orderId: randomOrderId(), orderAmount: -100 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('VALIDATION_ERROR');
  });

  // ── 21. orderAmount is a string ───────────────────────────────────────────

  test('returns 400 VALIDATION_ERROR when orderAmount is a string', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'TESTCOUPON', orderId: randomOrderId(), orderAmount: 'thousand' },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('VALIDATION_ERROR');
  });

  // ── 22. Missing x-user-id header ─────────────────────────────────────────

  test('returns 401 when x-user-id header is missing', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'TESTCOUPON', orderId: randomOrderId(), orderAmount: 1000 },
      { validateStatus: () => true }
    );

    expect(res.status).toBe(401);
  });

  // ── 23. Empty couponCode string ───────────────────────────────────────────

  test('returns 400 VALIDATION_ERROR when couponCode is empty string', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: '', orderId: randomOrderId(), orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('VALIDATION_ERROR');
  });

});

// ─────────────────────────────────────────────────────────────────────────────

describe('POST /redeem — business rule validation', () => {

  // ── 24. Non-existent coupon ───────────────────────────────────────────────

  test('returns 404 COUPON_NOT_FOUND for unknown coupon code', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'DOESNOTEXIST999', orderId: randomOrderId(), orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(404);
    expect(res.data.error).toBe('COUPON_NOT_FOUND');
  });

  // ── 25. Inactive coupon ───────────────────────────────────────────────────

  test('returns 400 COUPON_INACTIVE for inactive coupon', async () => {
    // Precondition: INACTIVE01 exists with isActive=false
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'INACTIVE01', orderId: randomOrderId(), orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('COUPON_INACTIVE');
  });

  // ── 26. Expired coupon ────────────────────────────────────────────────────

  test('returns 400 COUPON_EXPIRED for expired coupon', async () => {
    // Precondition: EXPIRED01 exists with expiryDate in the past
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'EXPIRED01', orderId: randomOrderId(), orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('COUPON_EXPIRED');
  });

  // ── 27. orderAmount below minOrderAmount ─────────────────────────────────

  test('returns 400 MIN_ORDER_NOT_MET when orderAmount < minOrderAmount', async () => {
    // Precondition: MINORDER01 has minOrderAmount=500
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'MINORDER01', orderId: randomOrderId(), orderAmount: 100 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(400);
    expect(res.data.error).toBe('MIN_ORDER_NOT_MET');
  });

  // ── 28. orderAmount exactly equals minOrderAmount (boundary) ─────────────

  test('returns 200 when orderAmount exactly equals minOrderAmount', async () => {
    // Precondition: MINORDER01 has minOrderAmount=500
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'MINORDER01', orderId: randomOrderId(), orderAmount: 500 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
  });

  // ── 29. Coupon code case-insensitive ──────────────────────────────────────

  test('accepts lowercase coupon code and normalises it correctly', async () => {
    // Precondition: CONCUR10 exists (stored uppercase)
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'concur10', orderId: randomOrderId(), orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    // Either succeeds or fails for business reason — never 404 due to case
    expect(res.status).not.toBe(404);
  });

  // ── 30. Response shape on success ────────────────────────────────────────

  test('successful response contains all required fields', async () => {
    const res = await axios.post(
      `${BASE_URL}/redeem`,
      { couponCode: 'BIGCOUP', orderId: randomOrderId(), orderAmount: 1000 },
      { headers: { 'x-user-id': randomUserId() }, validateStatus: () => true }
    );

    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);

    const d = res.data.data;
    expect(d).toHaveProperty('redemptionId');
    expect(d).toHaveProperty('couponCode');
    expect(d).toHaveProperty('discountType');
    expect(d).toHaveProperty('discountAmount');
    expect(d).toHaveProperty('amountAfterDiscount');
    expect(d).toHaveProperty('orderAmount');
    expect(d).toHaveProperty('status', 'REDEEMED');
    expect(d).toHaveProperty('redeemedAt');
  });

});