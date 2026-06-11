// concurrency-test.js

import axios from 'axios';

const API_URL = 'http://localhost:3000/redeem';
const CONCURRENT_REQUESTS = 200;

async function runTest() {
  console.log('🚀 Starting concurrency test...');
  console.log(`📊 Test Config: ${CONCURRENT_REQUESTS} concurrent requests to ${API_URL}\n`);

  // Pre-test: Health check
  try {
    const health = await axios.get('http://localhost:3000/health');
    console.log('✅ Server is running\n');
  } catch (err) {
    console.error('❌ Server is not running. Start it with: npm run dev');
    process.exit(1);
  }

  const requests = Array.from(
    { length: CONCURRENT_REQUESTS },
    (_, i) =>
      axios.post(
        API_URL,
        {
          couponCode: 'DISH50',
          orderId: `order_101_${i}`,
          orderAmount: 1500,
        },
        {
          headers: {
            'x-user-id': `user_111_${i}`,
          },
          validateStatus: () => true, // don't throw on 4xx/5xx
        }
      )
  );

  const results = await Promise.allSettled(requests);

  let success = 0;
  let exhausted = 0;
  let duplicate = 0;
  let otherFailures = 0;

  const failureDetails = [];

  results.forEach((result, index) => {
    const userId = `user_111_${index}`;
    const orderId = `order_101_${index}`;

    if (result.status !== 'fulfilled') {
      otherFailures++;

      failureDetails.push({
        userId,
        orderId,
        errorType: 'REQUEST_REJECTED',
        error: result.reason?.message || result.reason,
      });

      return;
    }

    const response = result.value;

    if (response.status === 200 || response.status === 201) {
      success++;

      console.log(
        `[✅ SUCCESS] userId=${userId} orderId=${orderId}`
      );

    } else if (response.data?.code === 'COUPON_EXHAUSTED') {
      exhausted++;

      console.log(
        `[⚠️ EXHAUSTED] userId=${userId} orderId=${orderId}`
      );

    } else if (response.data?.code === 'COUPON_ALREADY_REDEEMED') {
      duplicate++;

      console.log(
        `[⚠️ DUPLICATE] userId=${userId} orderId=${orderId}`
      );

    } else {
      otherFailures++;

      failureDetails.push({
        userId,
        orderId,
        status: response.status,
        errorCode: response.data?.code,
        message: response.data?.error?.message || response.data?.message,
      });

      console.log(
        `[❌ FAILURE] userId=${userId} orderId=${orderId} status=${response.status} code=${response.data?.code}`
      );
    }
  });

  console.log('\n===== RESULTS =====');
  console.log(`Total Requests : ${CONCURRENT_REQUESTS}`);
  console.log(`✅ Success        : ${success}`);
  console.log(`⚠️ Exhausted      : ${exhausted}`);
  console.log(`⚠️ Duplicate      : ${duplicate}`);
  console.log(`❌ Other Failures : ${otherFailures}`);

  if (failureDetails.length > 0) {
    console.log('\n===== FAILURE DETAILS =====');
    console.table(failureDetails);
  }

  // Test expectations
  console.log('\n===== TEST ANALYSIS =====');
  if (success === CONCURRENT_REQUESTS) {
    console.log('✅ PASS: All requests succeeded');
  } else if (success > 0 && exhausted > 0 && otherFailures === 0) {
    console.log('⚠️ PARTIAL: Coupon usage limit was reached (this may be expected)');
  } else if (otherFailures > 0) {
    console.log('❌ FAIL: Some requests had unexpected failures');
    console.log('First 5 failures:');
    failureDetails.slice(0, 5).forEach(f => {
      console.log(`  - ${f.userId}: ${f.message || f.errorCode}`);
    });
  }
}

runTest().catch(console.error);


  // runTest().catch(console.error);








// // concurrency-test.js

// import axios from 'axios'; 

// const API_URL = 'http://localhost:3000/redeem'; // update endpoint

// const CONCURRENT_REQUESTS = 200;

// async function runTest() {
//   const requests = Array.from(
//     { length: 200 },
//     (_, i) =>
//       axios.post(
//         API_URL,
//         {
//           coupon: 'DISH50',
//           orderId: `order_${i}`,
//           orderAmount: 1500,
//         },
//         {
//           headers: {
//             'x-user-id': `user_${i}`, // unique users
//           }
//           ,
//           validateStatus: () => true, // don't throw on 4xx/5xx
//         }
//       )
//   );

//   const results = await Promise.allSettled(requests);

//   let success = 0;
//   let exhausted = 0;
//   let duplicate = 0;
//   let otherFailures = 0;

//   results.forEach((result) => {
//     if (result.status !== 'fulfilled') {
//       otherFailures++;
//       return;
//     }

//     const response = result.value;

//     if (response.status === 200 || response.status === 201) {
//       success++;
//     } else if (
//       response.data?.code === 'COUPON_EXHAUSTED'
//     ) {
//       exhausted++;
//     } else if (
//       response.data?.code === 'COUPON_ALREADY_REDEEMED'
//     ) {
//       duplicate++;
//     } else {
//       otherFailures++;
//     }
//   });

//   console.log('\n===== RESULTS =====');
//   console.log(`Total Requests : ${CONCURRENT_REQUESTS}`);
//   console.log(`Success        : ${success}`);
//   console.log(`Exhausted      : ${exhausted}`);
//   console.log(`Duplicate      : ${duplicate}`);
//   console.log(`Other Failures : ${otherFailures}`);
// }

// runTest().catch(console.error);