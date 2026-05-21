require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const {
  enqueueMetaLeadJob,
  startMetaLeadsWorker,
  stopMetaLeadsWorker
} = require('../lib/queues/fb-leads');
const { closeRedisConnection } = require('../lib/redis');

const SEMI_PAGE_ID = '122099543643299876';

function waitForJob(job, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Job timed out')), timeoutMs);
    job.waitUntilFinished(job.queue || job.queueEvents)
      .then((result) => { clearTimeout(timer); resolve({ ok: true, result }); })
      .catch((err) => { clearTimeout(timer); resolve({ ok: false, error: err.message }); });
  });
}

// BullMQ requires a QueueEvents instance for waitUntilFinished — make a tiny shim
const { QueueEvents } = require('bullmq');
const { getRedisConnection } = require('../lib/redis');

(async () => {
  startMetaLeadsWorker();

  const queueEvents = new QueueEvents('meta-leads', { connection: getRedisConnection() });
  await queueEvents.waitUntilReady();

  async function runCase(label, payload) {
    console.log(`\n=== ${label} ===`);
    const job = await enqueueMetaLeadJob(payload);
    if (!job) { console.log('  FAIL: queue not configured'); return; }
    try {
      const result = await job.waitUntilFinished(queueEvents, 10000);
      console.log('  RESULT:', JSON.stringify(result));
    } catch (err) {
      console.log('  FAILED:', err.message);
    }
  }

  await runCase('Test 1: unknown page_id → expect skipped/no-client-mapping', {
    webhookLead: {
      leadgen_id: 'fake-leadgen-unknown',
      page_id: '999999999999999',
      form_id: '999999999999999',
      field_data: [
        { name: 'full_name', values: ['Verify User'] },
        { name: 'phone_number', values: ['+919999999999'] }
      ]
    }
  });

  await runCase('Test 2: known page_id but no phone → expect skipped/no-phone', {
    webhookLead: {
      leadgen_id: 'fake-leadgen-no-phone',
      page_id: SEMI_PAGE_ID,
      form_id: SEMI_PAGE_ID,
      field_data: [
        { name: 'full_name', values: ['Verify NoPhone'] },
        { name: 'email', values: ['verify@example.com'] }
      ]
    }
  });

  console.log('\n--- cleanup ---');
  await queueEvents.close();
  await stopMetaLeadsWorker();
  await closeRedisConnection();
  process.exit(0);
})();
