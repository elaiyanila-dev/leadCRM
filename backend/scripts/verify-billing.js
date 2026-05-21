// Unit-tests the billing logic that does NOT require live Razorpay keys:
//   - plan catalog
//   - webhook signature verification (sign + verify roundtrip)
//   - order-payment signature verification
// Live order/checkout flow requires real RAZORPAY_KEY_ID/SECRET and is tested manually.

process.env.RAZORPAY_WEBHOOK_SECRET = 'probe-webhook-secret';
process.env.RAZORPAY_KEY_SECRET = 'probe-key-secret';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), override: false });
const crypto = require('crypto');
const { getPlan, listPlans } = require('../lib/billing/plans');
const { verifyWebhookSignature, verifyOrderPaymentSignature } = require('../lib/billing/razorpay');

let pass = 0, fail = 0;
const check = (label, ok, info = '') => {
  if (ok) { console.log(`  ✅ ${label} ${info}`); pass++; }
  else { console.log(`  ❌ ${label} ${info}`); fail++; }
};

console.log('--- verify-billing ---');

console.log('\n[1] Plan catalog:');
check('starter plan resolves', getPlan('starter')?.key === 'starter');
check('pro plan resolves', getPlan('pro')?.key === 'pro');
check('case-insensitive lookup', getPlan('STARTER')?.key === 'starter');
check('unknown plan returns null', getPlan('enterprise') === null);
check('listPlans returns >= 2 entries', listPlans().length >= 2);

const starter = getPlan('starter');
check('starter has pricePaise', typeof starter.pricePaise === 'number' && starter.pricePaise > 0);
check('starter has limits', starter.limits?.monthlyLeads > 0);

console.log('\n[2] Webhook HMAC verification:');
const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_xxx' } } } });
const goodSig = crypto.createHmac('sha256', 'probe-webhook-secret').update(rawBody).digest('hex');
check('valid signature accepted', verifyWebhookSignature({ rawBody, signature: goodSig }) === true);
check('tampered body rejected', verifyWebhookSignature({ rawBody: rawBody + 'X', signature: goodSig }) === false);
check('wrong signature rejected', verifyWebhookSignature({ rawBody, signature: 'a'.repeat(64) }) === false);
check('missing signature rejected', verifyWebhookSignature({ rawBody, signature: '' }) === false);
check('missing body rejected', verifyWebhookSignature({ rawBody: '', signature: goodSig }) === false);

console.log('\n[3] Order-payment signature verification (Razorpay client-side):');
const orderId = 'order_test123';
const paymentId = 'pay_test456';
const orderSig = crypto.createHmac('sha256', 'probe-key-secret').update(`${orderId}|${paymentId}`).digest('hex');
check('valid order-payment signature accepted', verifyOrderPaymentSignature({ orderId, paymentId, signature: orderSig }) === true);
check('tampered payment id rejected', verifyOrderPaymentSignature({ orderId, paymentId: 'pay_other', signature: orderSig }) === false);
check('missing args rejected', verifyOrderPaymentSignature({ orderId, paymentId, signature: '' }) === false);

console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} pass / ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
