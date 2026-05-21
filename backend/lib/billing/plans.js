// Plan catalog. Prices in paise (₹1 = 100 paise). Keep in sync with what's
// configured in Razorpay Dashboard → Plans (the `razorpayPlanId` field).

const PLANS = {
  starter: {
    key: 'starter',
    name: 'Starter',
    pricePaise: 99900, // ₹999/mo
    currency: 'INR',
    interval: 'month',
    limits: {
      monthlyLeads: 100,
      agents: 1
    },
    razorpayPlanId: process.env.RAZORPAY_PLAN_STARTER || ''
  },
  pro: {
    key: 'pro',
    name: 'Pro',
    pricePaise: 299900, // ₹2,999/mo
    currency: 'INR',
    interval: 'month',
    limits: {
      monthlyLeads: 1000,
      agents: 5
    },
    razorpayPlanId: process.env.RAZORPAY_PLAN_PRO || ''
  }
};

function getPlan(key) {
  return PLANS[String(key || '').toLowerCase()] || null;
}

function listPlans() {
  return Object.values(PLANS);
}

module.exports = { PLANS, getPlan, listPlans };
