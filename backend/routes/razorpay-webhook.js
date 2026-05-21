const router = require('express').Router();
const supabase = require('../lib/supabase');
const { verifyWebhookSignature } = require('../lib/billing/razorpay');

function eventClientId(event) {
  const notes = event?.payload?.payment?.entity?.notes
    || event?.payload?.order?.entity?.notes
    || event?.payload?.subscription?.entity?.notes
    || {};
  return notes.client_id || null;
}

function eventOrderId(event) {
  return event?.payload?.payment?.entity?.order_id
    || event?.payload?.order?.entity?.id
    || null;
}

async function recordEvent({ event, rawPayload, clientId, orderRowId, subscriptionRowId }) {
  await supabase.from('billing_events').insert([{
    client_id: clientId || null,
    subscription_id: subscriptionRowId || null,
    order_id: orderRowId || null,
    event_type: String(event?.event || 'unknown'),
    razorpay_event_id: event?.id || null,
    raw_payload: rawPayload
  }]);
}

router.post('/', async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  if (!verifyWebhookSignature({ rawBody: req.rawBody, signature })) {
    return res.status(401).json({ error: 'Invalid signature.' });
  }

  const event = req.body || {};
  const eventType = String(event.event || '');
  const clientId = eventClientId(event);
  const rzpOrderId = eventOrderId(event);

  let orderRowId = null;
  if (rzpOrderId) {
    const { data: orderRow } = await supabase
      .from('billing_orders')
      .select('id')
      .eq('razorpay_order_id', rzpOrderId)
      .maybeSingle();
    orderRowId = orderRow?.id || null;
  }

  if (eventType === 'payment.captured' && orderRowId) {
    await supabase
      .from('billing_orders')
      .update({
        status: 'paid',
        razorpay_payment_id: event?.payload?.payment?.entity?.id || null,
        updated_at: new Date().toISOString()
      })
      .eq('id', orderRowId);
  }

  if (eventType === 'payment.failed' && orderRowId) {
    await supabase
      .from('billing_orders')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', orderRowId);
  }

  await recordEvent({
    event,
    rawPayload: event,
    clientId,
    orderRowId,
    subscriptionRowId: null
  });

  res.status(200).json({ ok: true });
});

module.exports = router;
