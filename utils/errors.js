export class AppError extends Error {
  
  constructor(message, statusCode = 500, errorCode = 'INTERNAL_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    Error.captureStackTrace(this, this.constructor);
  }
}

export const errorHandler = (err, req, res, _next) => {
  // Mongoose duplicate-key error → 409
  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      error: 'DUPLICATE_CODE',
      message: 'Coupon code already exists',
    });
  }

  // Mongoose validation error → 400
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors)
      .map((e) => e.message)
      .join(', ');
    return res.status(400).json({
      success: false,
      error: 'VALIDATION_ERROR',
      message,
    });
  }

  const statusCode = err.statusCode || 500;
  const errorCode  = err.errorCode  || 'INTERNAL_ERROR';
  const message    = err.message    || 'An unexpected error occurred';

  // Log unexpected server errors
  if (statusCode >= 500) {
    console.error(`[${new Date().toISOString()}] ${errorCode}: ${message}`, err.stack);
  }

  return res.status(statusCode).json({
    success: false,
    error: errorCode,
    message,
  });
};

export default { AppError, errorHandler };