import 'dotenv/config';
import express from 'express';
import { connectDB } from './config/db.js';
import couponRoutes from './routes/coupon.route.js';
import redeemRoutes from './routes/redeem.route.js';
import revertRoutes from './routes/revert.route.js';
import { errorHandler } from './utils/errors.js';

const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  console.log('✅ [health] Health check');
  return res.json({ ok: true });
});

// Import and use your routes here
app.use('/coupons', couponRoutes);
app.use('/redeem', redeemRoutes);
app.use('/redemption', revertRoutes);

app.use(errorHandler);

async function start() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`✅ [server] Server listening on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('❌ [server] Startup failed:', err);
    process.exit(1);
  }
}


if (process.env.NODE_ENV !== 'test') {
  start();
}

export default app;