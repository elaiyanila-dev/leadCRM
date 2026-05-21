const router = require('express').Router();
const supabase = require('../lib/supabase');
const { requireAuth } = require('../lib/auth');
const { getPlan, listPlans } = require('../lib/billing/plans');
const {
  getRazorpayClient,
  getRazorpayKeys,
  isRazorpayConfigured,
  verifyOrderPaymentSignature
} = require('../lib/billing/razorpay');

function serializePlan(plan) {
  return {
    key: plan.key,
    name: plan.name,
    pricePaise: plan.pricePaise,
    priceDisplay: `₹${(plan.pricePaise / 100).toFixed(2)}/${plan.interval}`,
    currency: plan.currency,
    interval: plan.interval,
    limits: plan.limits
  };
}

router.get('/plans', (req, res) => {
  res.json({
    plans: listPlans().map(serializePlan),
    razorpayKeyId: getRazorpayKeys().keyId || null
  });
});

router.get('/current', requireAuth, async (req, res) => {
  const { data: subscription, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('client_id', req.auth.clientId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });

  const plan = subscription ? getPlan(subscription.plan_key) : null;

  res.json({
    subscription: subscription || null,
    plan: plan ? serializePlan(plan) : null,
    razorpayConfigured: isRazorpayConfigured()
  });
});

router.post('/orders', requireAuth, async (req, res) => {
  const planKey = String(req.body?.plan_key || '').toLowerCase();
  const plan = getPlan(planKey);
  if (!plan) return res.status(422).json({ error: 'Unknown plan.' });

  const rzp = getRazorpayClient();
  if (!rzp) {
    return res.status(503).json({ error: 'Razorpay is not configured on the server. Set RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET in backend/.env.' });
  }

  let order;
  try {
    order = await rzp.orders.create({
      amount: plan.pricePaise,
      currency: plan.currency,
      receipt: `client-${req.auth.clientId.slice(0, 8)}-${Date.now()}`,
      notes: {
        client_id: req.auth.clientId,
        plan_key: plan.key
      }
    });
  } catch (rzpError) {
    console.error('Razorpay order create failed:', rzpError?.error?.description || rzpError.message);
    return res.status(502).json({ error: rzpError?.error?.description || 'Could not create Razorpay order.' });
  }

  const { data: dbOrder, error: insertError } = await supabase
    .from('billing_orders')
    .insert([{
      client_id: req.auth.clientId,
      plan_key: plan.key,
      amount_paise: plan.pricePaise,
      currency: plan.currency,
      status: 'created',
      razorpay_order_id: order.id
    }])
    .select()
    .single();

  if (insertError) {
    console.error('billing_orders insert failed:', insertError.message);
    return res.status(500).json({ error: 'Order saved on Razorpay but not on our side. Please try again.' });
  }

  res.json({
    order: dbOrder,
    razorpayOrder: { id: order.id, amount: order.amount, currency: order.currency },
    razorpayKeyId: getRazorpayKeys().keyId
  });
});

router.post('/orders/:orderId/confirm', requireAuth, async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};

  if (!verifyOrderPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature
  })) {
    return res.status(401).json({ error: 'Invalid Razorpay signature.' });
  }

  const { data: order, error: lookupError } = await supabase
    .from('billing_orders')
    .select('*')
    .eq('id', req.params.orderId)
    .eq('client_id', req.auth.clientId)
    .maybeSingle();

  if (lookupError || !order) return res.status(404).json({ error: 'Order not found for this workspace.' });
  if (order.razorpay_order_id !== razorpay_order_id) return res.status(409).json({ error: 'Order id mismatch.' });

  const { error: updateError } = await supabase
    .from('billing_orders')
    .update({ status: 'paid', razorpay_payment_id, updated_at: new Date().toISOString() })
    .eq('id', order.id);

  if (updateError) return res.status(500).json({ error: updateError.message });

  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days

  await supabase.from('subscriptions').insert([{
    client_id: req.auth.clientId,
    plan_key: order.plan_key,
    status: 'active',
    current_period_start: now.toISOString(),
    current_period_end: periodEnd.toISOString()
  }]);

  res.json({ ok: true });
});

module.exports = router;
