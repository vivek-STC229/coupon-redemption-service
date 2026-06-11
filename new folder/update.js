import axios from 'axios';

Promise.all([
  axios.patch('http://localhost:3000/coupons/DISH50', {
    code: "yoyo31",
    description: "yoyoyoyo 1",
    discountValue: 11,
    minOrderAmount: 1200,
    _id: "487548",
    discountType: "fixed",
    usedCount: 11,
    __v: 2
  }),
  axios.patch('http://localhost:3000/coupons/DISH50', {
    code: "yoyo31",
    description: "request 2",
    discountValue: 22,
    minOrderAmount: 1200,
    _id: "487548",
    discountType: "fixed",
    usedCount: 11,
    __v: 2
  })
])
  .then((responses) => {
    console.log('Request 1:', responses[0].data);
    console.log('Request 2:', responses[1].data);
  })
  .catch((error) => {
    console.error(error.response?.data || error.message);
  });