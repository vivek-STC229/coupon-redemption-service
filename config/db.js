import mongoose from 'mongoose';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/coupon_db?replicaSet=rs0&directConnection=true';

export async function connectDB() {
  console.log('🔌 [connectDB] Connecting to MongoDB at:', MONGO_URI);
  try {
    await mongoose.connect(MONGO_URI);
    console.log('✅ [connectDB] Connected to MongoDB');

  } catch (err) {
    console.error('❌ [connectDB] Failed to connect to MongoDB:', {
      message: err.message,
      code: err.code,
      stack: err.stack,
    });
    throw err;
  }
}
