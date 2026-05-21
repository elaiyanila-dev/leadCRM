const crypto = require('crypto');
const Razorpay = require('razorpay');

function getRazorpayKeys() {
  return {
    keyId: String(process.env.RAZORPAY_KEY_ID || '').trim(),
    keySecret: String(process.env.RAZORPAY_KEY_SECRET || '').trim(),
    webhookSecret: String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim()
  };
}

function isRazorpayConfigured() {
  const { keyId, keySecret } = getRazorpayKeys();
  return Boolean(keyId && keySecret);
}

let cachedClient = null;
function getRazorpayClient() {
  if (cachedClient) return cachedClient;
  const { keyId, keySecret } = getRazorpayKeys();
  if (!keyId || !keySecret) return null;
  cachedClient = new Razorpay({ key_id: keyId, key_secret: keySecret });
  return cachedClient;
}

// Razorpay webhook signature: HMAC-SHA256 of raw body using webhook secret.
function verifyWebhookSignature({ rawBody, signature }) {
  const { webhookSecret } = getRazorpayKeys();
  if (!webhookSecret) return false;
  if (!signature || !rawBody) return false;

  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(String(signature), 'hex'));
  } catch (_e) {
    return false;
  }
}

// Order-payment confirmation signature on the client side:
// HMAC-SHA256 of `${razorpay_order_id}|${razorpay_payment_id}` with key_secret.
function verifyOrderPaymentSignature({ orderId, paymentId, signature }) {
  const { keySecret } = getRazorpayKeys();
  if (!keySecret) return false;
  if (!orderId || !paymentId || !signature) return false;

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(String(signature), 'hex'));
  } catch (_e) {
    return false;
  }
}

module.exports = {
  getRazorpayKeys,
  getRazorpayClient,
  isRazorpayConfigured,
  verifyOrderPaymentSignature,
  verifyWebhookSignature
};
