require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { consumeRateLimit, resetRateLimit } = require('../lib/rate-limit');
const { closeRedisConnection } = require('../lib/redis');

const KEY = 'rl:test:verify-rate-limit';

(async () => {
  await resetRateLimit(KEY);

  console.log('\n--- 6 calls with max=5, window=10s ---');
  for (let i = 1; i <= 6; i += 1) {
    const result = await consumeRateLimit({ key: KEY, max: 5, windowSeconds: 10 });
    console.log(`  call ${i}:`, result);
  }

  console.log('\n--- reset, then 1 more should be allowed ---');
  await resetRateLimit(KEY);
  const afterReset = await consumeRateLimit({ key: KEY, max: 5, windowSeconds: 10 });
  console.log('  after reset:', afterReset);

  await resetRateLimit(KEY);
  await closeRedisConnection();
  process.exit(0);
})();
