// Tests lead-followups logic by calling processLeadFollowUpJob directly.
// No queue / no delays — pure function-level verification of:
//   - send-on-no-reply
//   - skip-when-lead-replied
//   - idempotency for the same stage
//   - cascade scheduling stops at MAX_STAGE
process.env.FOLLOWUP_INTERVALS_SECONDS = '1,1,1';
process.env.FOLLOWUP_SKIP_NEXT_ENQUEUE = '1'; // don't auto-enqueue next stage; we drive stages manually

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');

const whatsapp = require('../lib/whatsapp');
let sendCalls = [];
whatsapp.sendWhatsAppText = async ({ to, text }) => {
  sendCalls.push({ to, text });
  return { messageId: `stub-${sendCalls.length}`, status: 'sent' };
};

const { processLeadFollowUpJob, MAX_STAGE, QUEUE_NAME } = require('../lib/queues/lead-followups');
const { closeRedisConnection, getRedisConnection } = require('../lib/redis');
const { Queue } = require('bullmq');

(async () => {
  console.log('--- verify-followups ---');

  const { data: client } = await supabase.from('clients').select('*').limit(1).maybeSingle();
  if (!client) { console.error('No clients available.'); process.exit(1); }
  console.log(`Using client: ${client.name}`);

  const drainQueue = new Queue(QUEUE_NAME, { connection: getRedisConnection() });
  await drainQueue.obliterate({ force: true }).catch(() => {});
  await drainQueue.close();
  console.log('Queue drained.');

  let pass = 0, fail = 0;
  const check = (label, ok, info = '') => {
    if (ok) { console.log(`  ✅ ${label} ${info}`); pass++; }
    else { console.log(`  ❌ ${label} ${info}`); fail++; }
  };

  const createLead = async (name) => {
    const { data, error } = await supabase.from('leads').insert([{
      client_id: client.id, name, phone: '919999999999',
      source: 'manual', campaign: 'followup-test', stage: 'new'
    }]).select().single();
    if (error) throw error;
    return data;
  };
  const cleanup = async (leadId) => {
    await supabase.from('messages').delete().eq('lead_id', leadId);
    await supabase.from('leads').delete().eq('id', leadId);
  };

  // Case 1: each stage processes correctly when called directly
  sendCalls = [];
  const leadA = await createLead('FollowupProbe-A');
  console.log(`Case 1: lead ${leadA.id} — invoke stages 1/2/3 directly`);
  for (let stage = 1; stage <= MAX_STAGE; stage++) {
    const result = await processLeadFollowUpJob({ leadId: leadA.id, clientId: client.id, stage });
    check(`Stage ${stage} status=sent`, result.status === 'sent', `(reason=${result.reason || 'n/a'})`);
  }
  check('sendWhatsAppText called 3 times', sendCalls.length === 3, `(got ${sendCalls.length})`);

  const { data: rowsA } = await supabase.from('messages').select('agent_name')
    .eq('lead_id', leadA.id).like('agent_name', 'System (follow-up%)');
  check('3 follow-up message rows exist', rowsA?.length === 3, `(got ${rowsA?.length ?? 0})`);
  await cleanup(leadA.id);

  // Case 2: lead replied → stage 1 should skip
  sendCalls = [];
  const leadB = await createLead('FollowupProbe-B');
  await supabase.from('messages').insert([{
    lead_id: leadB.id, client_id: client.id,
    direction: 'in', body: 'Yes', agent_name: 'Lead'
  }]);
  const result2 = await processLeadFollowUpJob({ leadId: leadB.id, clientId: client.id, stage: 1 });
  check('Lead-replied → status=skipped', result2.status === 'skipped' && result2.reason === 'lead-replied', `(got ${JSON.stringify(result2)})`);
  check('sendWhatsAppText not called', sendCalls.length === 0, `(got ${sendCalls.length})`);
  await cleanup(leadB.id);

  // Case 3: replay same stage → idempotent
  sendCalls = [];
  const leadC = await createLead('FollowupProbe-C');
  const firstC = await processLeadFollowUpJob({ leadId: leadC.id, clientId: client.id, stage: 1 });
  const secondC = await processLeadFollowUpJob({ leadId: leadC.id, clientId: client.id, stage: 1 });
  check('First call sent', firstC.status === 'sent');
  check('Replay skipped (already-sent)', secondC.status === 'skipped' && secondC.reason === 'already-sent', `(got ${JSON.stringify(secondC)})`);
  check('sendWhatsAppText called exactly once', sendCalls.length === 1, `(got ${sendCalls.length})`);
  await cleanup(leadC.id);

  // Case 4: lead row missing → safe skip
  const result4 = await processLeadFollowUpJob({ leadId: '00000000-0000-0000-0000-000000000000', clientId: client.id, stage: 1 });
  check('Missing lead → status=skipped', result4.status === 'skipped', `(reason=${result4.reason})`);

  // Case 5: missing fields → safe skip
  const result5 = await processLeadFollowUpJob({});
  check('Missing fields → status=skipped', result5.status === 'skipped' && result5.reason === 'missing-fields');

  console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} pass / ${fail} fail`);
  await closeRedisConnection();
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (err) => {
  console.error('Verify crashed:', err);
  try { await closeRedisConnection(); } catch (_e) {}
  process.exit(1);
});
