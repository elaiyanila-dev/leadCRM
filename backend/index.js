const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf.toString('utf8');
  }
}));

// Routes
app.use('/api/auth',      require('./routes/auth'));
app.use('/api/clients',   require('./routes/clients'));
app.use('/api/leads',     require('./routes/leads'));
app.use('/api/messages',  require('./routes/messages'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/billing',   require('./routes/billing'));
app.use('/webhook/whatsapp', require('./routes/whatsapp-webhook'));
app.use('/webhook/google', require('./routes/google-webhook'));
app.use('/webhook/razorpay', require('./routes/razorpay-webhook'));
app.use('/webhook',       require('./routes/webhook'));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

const { startMetaLeadsWorker, stopMetaLeadsWorker } = require('./lib/queues/fb-leads');
const { startLeadFollowUpsWorker, stopLeadFollowUpsWorker } = require('./lib/queues/lead-followups');
const { closeRedisConnection } = require('./lib/redis');

startMetaLeadsWorker();
startLeadFollowUpsWorker();

const PORT = process.env.PORT || 3001;
const server = app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));

async function shutdown(signal) {
  console.log(`\n${signal} received, shutting down...`);
  server.close();
  await stopMetaLeadsWorker();
  await stopLeadFollowUpsWorker();
  await closeRedisConnection();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
