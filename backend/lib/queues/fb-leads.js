const { Queue, Worker } = require('bullmq');
const supabase = require('../supabase');
const { getRedisConnection } = require('../redis');
const { processNewLead, resolveMetaClient } = require('../lead-workflow');
const { fetchMetaLeadDetails, getMetaLeadValues } = require('../meta');

const QUEUE_NAME = 'meta-leads';
const JOB_NAME = 'process-meta-lead';

let queue = null;
let worker = null;

function getQueue() {
  if (queue) return queue;
  const connection = getRedisConnection();
  if (!connection) return null;
  queue = new Queue(QUEUE_NAME, { connection });
  queue.on('error', (error) => {
    console.error('[meta-leads queue] error:', error.message);
  });
  return queue;
}

async function enqueueMetaLeadJob(payload) {
  const q = getQueue();
  if (!q) return null;

  return q.add(JOB_NAME, payload, {
    attempts: 5,
    backoff: { type: 'exponential', delay: 30000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { count: 100 }
  });
}

async function processMetaLeadJob(jobData = {}) {
  const webhookLead = jobData.webhookLead || {};
  const { leadgen_id, page_id, form_id } = webhookLead;

  const client = await resolveMetaClient({ pageId: page_id, formId: form_id });
  if (!client?.id) {
    console.log(
      `[meta-leads] no CRM client mapping for lead ${leadgen_id || 'unknown'} (page ${page_id || 'n/a'}, form ${form_id || 'n/a'})`
    );
    return { status: 'skipped', reason: 'no-client-mapping' };
  }

  let metaLead = null;
  if (Array.isArray(webhookLead.field_data) && webhookLead.field_data.length) {
    metaLead = {
      ...webhookLead,
      id: leadgen_id || webhookLead.id || null,
      page_id,
      form_id
    };
  } else if (leadgen_id) {
    metaLead = await fetchMetaLeadDetails({ leadgenId: leadgen_id, client });
  }

  const values = getMetaLeadValues(metaLead || {}, webhookLead);

  if (values.metaLeadId) {
    const { data: existingLead, error: existingError } = await supabase
      .from('leads')
      .select('id')
      .eq('meta_lead_id', values.metaLeadId)
      .maybeSingle();

    if (existingError) {
      throw new Error(`Dedupe lookup failed for ${values.metaLeadId}: ${existingError.message}`);
    }

    if (existingLead?.id) {
      return { status: 'skipped', reason: 'duplicate', leadId: existingLead.id };
    }
  }

  if (!values.phone) {
    return { status: 'skipped', reason: 'no-phone', metaLeadId: values.metaLeadId };
  }

  const { data: lead, error } = await supabase
    .from('leads')
    .insert([{
      client_id: client.id,
      name: values.name,
      phone: values.phone,
      email: values.email || null,
      source: values.source,
      campaign: values.campaign,
      stage: 'new',
      score: 'cold',
      score_reason: 'Scoring in progress...',
      auto_wa_sent: false,
      meta_lead_id: values.metaLeadId || null,
      meta_page_id: values.metaPageId || null,
      meta_form_id: values.metaFormId || null,
      meta_campaign_id: values.metaCampaignId || null,
      meta_ad_id: values.metaAdId || null,
      meta_adset_id: values.metaAdsetId || null
    }])
    .select()
    .single();

  if (error || !lead) {
    throw new Error(`Lead insert failed for ${leadgen_id || 'unknown'}: ${error?.message || 'no row returned'}`);
  }

  const result = await processNewLead(lead, client);
  return {
    status: 'processed',
    leadId: lead.id,
    score: result?.score,
    sent: Boolean(result?.sent)
  };
}

function startMetaLeadsWorker() {
  if (worker) return worker;
  const connection = getRedisConnection();
  if (!connection) {
    console.log('[meta-leads worker] skipped — REDIS_URL is not set');
    return null;
  }

  worker = new Worker(QUEUE_NAME, async (job) => processMetaLeadJob(job.data), { connection });

  worker.on('completed', (job, result) => {
    console.log(`[meta-leads] job ${job.id} completed: ${result?.status}${result?.reason ? ` (${result.reason})` : ''}`);
  });
  worker.on('failed', (job, error) => {
    const attempts = job?.attemptsMade ?? 0;
    const max = job?.opts?.attempts ?? 0;
    console.error(`[meta-leads] job ${job?.id} failed on attempt ${attempts}/${max}: ${error.message}`);
  });
  worker.on('error', (error) => {
    console.error('[meta-leads worker] error:', error.message);
  });

  console.log('[meta-leads worker] started');
  return worker;
}

async function stopMetaLeadsWorker() {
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
  enqueueMetaLeadJob,
  processMetaLeadJob,
  startMetaLeadsWorker,
  stopMetaLeadsWorker
};
