import { AppError } from './errors.js';

const calculateDiscount = (coupon, orderAmount) => {

  let discountAmount;

  if (coupon.discountType === 'fixed') {
    // §6.1 — Fixed amount discount
    discountAmount = coupon.discountValue;
  } else {
    // §6.2 — Percentage discount, capped at maxDiscountAmount
    discountAmount = (orderAmount * coupon.discountValue) / 100;
    discountAmount = Math.min(discountAmount, coupon.maxDiscountAmount);
  }

  const amountAfterDiscount = orderAmount - discountAmount;


  // §BR-19 — amountAfterDiscount must never be negative
  if (amountAfterDiscount < 0) {
    throw new AppError(
      'Discount exceeds order amount — transaction would yield a negative payable',
      400,
      'NEGATIVE_PAYABLE'
    );
  }

  return {
    discountAmount: parseFloat(discountAmount.toFixed(2)),
    amountAfterDiscount: parseFloat(amountAfterDiscount.toFixed(2)),
  };
};

export { calculateDiscount };