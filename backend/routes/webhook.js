const router = require('express').Router();
const { enqueueMetaLeadJob, processMetaLeadJob } = require('../lib/queues/fb-leads');

// Facebook webhook verification
router.get('/facebook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === process.env.META_VERIFY_TOKEN) {
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// Facebook Lead Ads — new lead comes in
router.post('/facebook', async (req, res) => {
  res.sendStatus(200); // Always respond fast to Facebook

  try {
    for (const entry of req.body.entry || []) {
      for (const change of entry.changes || []) {
        if (change?.field !== 'leadgen') continue;

        const payload = { webhookLead: change.value || {} };

        const job = await enqueueMetaLeadJob(payload).catch((err) => {
          console.error('[meta-leads] enqueue failed:', err.message);
          return null;
        });

        if (!job) {
          // Redis unavailable — fall back to inline processing so leads aren't lost
          processMetaLeadJob(payload).catch((err) => {
            console.error('[meta-leads] inline fallback failed:', err.message);
          });
        }
      }
    }
  } catch (err) {
    console.error('Webhook error:', err.message);
  }
});

module.exports = router;
