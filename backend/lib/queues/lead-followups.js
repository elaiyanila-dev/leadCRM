const { Queue, Worker } = require('bullmq');
const supabase = require('../supabase');
const { getRedisConnection } = require('../redis');
const { sendWhatsAppText, normalizePhoneNumber } = require('../whatsapp');
const { insertMessageWithTrackingFallback, updateMessageByIdWithTrackingFallback } = require('../message-tracking');

const QUEUE_NAME = 'lead-followups';
const JOB_NAME = 'send-followup';
const MAX_STAGE = 3;

let queue = null;
let worker = null;

function getQueue() {
  if (queue) return queue;
  const connection = getRedisConnection();
  if (!connection) return null;
  queue = new Queue(QUEUE_NAME, { connection });
  queue.on('error', (error) => {
    console.error('[lead-followups queue] error:', error.message);
  });
  return queue;
}

function parseIntervals() {
  const raw = String(process.env.FOLLOWUP_INTERVALS_SECONDS || '86400,172800,259200').trim();
  return raw.split(',').map((part) => Math.max(0, Number(String(part).trim()))).slice(0, MAX_STAGE);
}

function delayForStage(stage) {
  const intervals = parseIntervals();
  const seconds = intervals[stage - 1];
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return seconds * 1000;
}

function agentTagForStage(stage) {
  return `System (follow-up ${stage})`;
}

function buildFollowUpText(stage, lead = {}, client = {}) {
  const name = (lead.name || 'there').trim();
  const businessName = (client.business_name || client.name || 'our team').trim();
  const campaign = lead.campaign ? ` about ${lead.campaign}` : '';

  if (stage === 1) {
    return `Hi ${name}, just checking in — did you get our earlier message${campaign}? Happy to share more details whenever you have a moment. — ${businessName}`;
  }
  if (stage === 2) {
    return `Hi ${name}, following up once more${campaign}. Let us know if you're still interested and we'll take it from there. — ${businessName}`;
  }
  return `Hi ${name}, last check-in from our side${campaign}. Reply here anytime if you'd like to continue. — ${businessName}`;
}

async function enqueueLeadFollowUp({ leadId, clientId, stage }) {
  const q = getQueue();
  if (!q) return null;
  if (!leadId || !clientId || !stage || stage < 1 || stage > MAX_STAGE) return null;

  const delayMs = delayForStage(stage);
  if (delayMs === null) return null;

  return q.add(JOB_NAME, { leadId, clientId, stage }, {
    delay: delayMs,
    attempts: 3,
    backoff: { type: 'exponential', delay: 60000 },
    removeOnComplete: { age: 86400 },
    removeOnFail: { count: 100 },
    jobId: `lead-${leadId}-stage-${stage}`
  });
}

async function leadHasInboundReply(leadId) {
  const { data, error } = await supabase
    .from('messages')
    .select('id')
    .eq('lead_id', leadId)
    .eq('direction', 'in')
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(`[lead-followups] inbound check failed for ${leadId}:`, error.message);
    return false;
  }
  return Boolean(data);
}

async function followUpAlreadySent(leadId, stage) {
  const { data, error } = await supabase
    .from('messages')
    .select('id')
    .eq('lead_id', leadId)
    .eq('direction', 'out')
    .eq('auto_sent', true)
    .eq('agent_name', agentTagForStage(stage))
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(`[lead-followups] idempotency check failed for ${leadId} stage ${stage}:`, error.message);
    return false;
  }
  return Boolean(data);
}

async function loadLead(leadId) {
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .eq('id', leadId)
    .maybeSingle();

  if (error) {
    console.error(`[lead-followups] lead lookup failed for ${leadId}:`, error.message);
    return null;
  }
  return data;
}

async function loadClient(clientId) {
  const { data, error } = await supabase
    .from('clients')
    .select('*')
    .eq('id', clientId)
    .maybeSingle();

  if (error) {
    console.error(`[lead-followups] client lookup failed for ${clientId}:`, error.message);
    return null;
  }
  return data;
}

async function processLeadFollowUpJob(jobData = {}) {
  const { leadId, clientId, stage } = jobData;
  if (!leadId || !clientId || !stage) {
    return { status: 'skipped', reason: 'missing-fields' };
  }

  if (await followUpAlreadySent(leadId, stage)) {
    return { status: 'skipped', reason: 'already-sent', stage };
  }

  if (await leadHasInboundReply(leadId)) {
    return { status: 'skipped', reason: 'lead-replied', stage };
  }

  const lead = await loadLead(leadId);
  if (!lead || lead.client_id !== clientId) {
    return { status: 'skipped', reason: 'lead-missing-or-moved', stage };
  }

  const phone = normalizePhoneNumber(lead.phone);
  if (!phone) {
    return { status: 'skipped', reason: 'no-phone', stage };
  }

  const client = await loadClient(clientId);
  if (!client) {
    return { status: 'skipped', reason: 'client-missing', stage };
  }

  const body = buildFollowUpText(stage, lead, client);

  const { data: messageRow, error: insertError } = await insertMessageWithTrackingFallback({
    lead_id: leadId,
    client_id: clientId,
    direction: 'out',
    body,
    agent_name: agentTagForStage(stage),
    auto_sent: true,
    whatsapp_status: 'pending'
  });

  if (insertError) {
    console.error(`[lead-followups] message insert failed for ${leadId} stage ${stage}:`, insertError.message);
  }

  let sendOk = false;
  let sendResult = null;
  let sendError = null;

  try {
    sendResult = await sendWhatsAppText({ to: phone, text: body, client });
    sendOk = Boolean(sendResult?.messageId || sendResult?.status === 'sent');
  } catch (err) {
    sendError = err;
    const apiError = err?.response?.data?.error;
    console.error(`[lead-followups] WhatsApp send failed for ${leadId} stage ${stage}:`, apiError?.message || err.message);
  }

  if (messageRow?.id) {
    const updates = { whatsapp_status: sendOk ? 'sent' : 'failed' };
    if (sendOk && sendResult?.messageId) updates.whatsapp_message_id = sendResult.messageId;
    if (!sendOk && sendError) {
      const metaError = sendError?.response?.data?.error;
      const code = metaError?.code;
      const codePart = code != null ? `Meta ${code}: ` : '';
      const detail = metaError?.message || sendError.message || 'Send failed.';
      updates.whatsapp_error = `${codePart}${detail}`.slice(0, 500);
    }
    await updateMessageByIdWithTrackingFallback(messageRow.id, updates).catch(() => {});
  }

  if (sendOk && stage < MAX_STAGE && !process.env.FOLLOWUP_SKIP_NEXT_ENQUEUE) {
    await enqueueLeadFollowUp({ leadId, clientId, stage: stage + 1 }).catch((err) => {
      console.error(`[lead-followups] failed to schedule next stage for ${leadId}:`, err.message);
    });
  }

  return { status: sendOk ? 'sent' : 'failed', stage, scheduledNext: sendOk && stage < MAX_STAGE };
}

function startLeadFollowUpsWorker() {
  if (worker) return worker;
  const connection = getRedisConnection();
  if (!connection) {
    console.log('[lead-followups worker] skipped — REDIS_URL is not set');
    return null;
  }

  worker = new Worker(QUEUE_NAME, async (job) => processLeadFollowUpJob(job.data), { connection });

  worker.on('completed', (job, result) => {
    console.log(`[lead-followups] job ${job.id} completed: ${result?.status}${result?.reason ? ` (${result.reason})` : ''}`);
  });
  worker.on('failed', (job, error) => {
    const attempts = job?.attemptsMade ?? 0;
    const max = job?.opts?.attempts ?? 0;
    console.error(`[lead-followups] job ${job?.id} failed on attempt ${attempts}/${max}: ${error.message}`);
  });
  worker.on('error', (error) => {
    console.error('[lead-followups worker] error:', error.message);
  });

  console.log('[lead-followups worker] started');
  return worker;
}

async function stopLeadFollowUpsWorker() {
  if (worker) {
    try { await worker.close(); } catch (_e) { /* ignore */ }
    worker = null;
  }
  if (queue) {
    try { await queue.close(); } catch (_e) { /* ignore */ }
    queue = null;
  }
}

module.exports = {
  QUEUE_NAME,
  MAX_STAGE,
  enqueueLeadFollowUp,
  processLeadFollowUpJob,
  startLeadFollowUpsWorker,
  stopLeadFollowUpsWorker
};
