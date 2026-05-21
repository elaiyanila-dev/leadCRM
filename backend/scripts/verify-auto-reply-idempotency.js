require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');
const { processNewLead } = require('../lib/lead-workflow');

(async () => {
  console.log('--- verify-auto-reply-idempotency ---');

  const { data: client } = await supabase
    .from('clients')
    .select('*')
    .limit(1)
    .maybeSingle();

  if (!client) {
    console.error('No clients in DB — cannot test.');
    process.exit(1);
  }

  console.log(`Using client: ${client.name} (${client.id})`);

  const { data: lead, error: leadErr } = await supabase
    .from('leads')
    .insert([{
      client_id: client.id,
      name: 'Idempotency Probe',
      phone: '0000000001',
      source: 'manual',
      campaign: 'idempotency-test',
      stage: 'new'
    }])
    .select()
    .single();

  if (leadErr || !lead) {
    console.error('Could not insert probe lead:', leadErr?.message);
    process.exit(1);
  }

  console.log(`Probe lead created: ${lead.id}`);

  try {
    const first = await processNewLead(lead, client);
    console.log('First call result:', JSON.stringify({ skipped: first.skipped, score: first.score, sent: !!first.sent }));

    const second = await processNewLead(lead, client);
    console.log('Second call result:', JSON.stringify({ skipped: second.skipped, reason: second.reason }));

    const { data: msgs } = await supabase
      .from('messages')
      .select('id, direction, auto_sent, whatsapp_status')
      .eq('lead_id', lead.id)
      .eq('direction', 'out')
      .eq('auto_sent', true);

    console.log(`Auto-reply rows for this lead: ${msgs?.length ?? 0}`);

    const passed = (!first.skipped) && second.skipped === true && (msgs?.length === 1);
    console.log(passed ? '\n✅ PASSED — second call was skipped, exactly 1 auto-reply row.' : '\n❌ FAILED');
  } finally {
    await supabase.from('messages').delete().eq('lead_id', lead.id);
    await supabase.from('leads').delete().eq('id', lead.id);
    console.log('Cleanup done.');
  }

  process.exit(0);
})().catch((err) => {
  console.error('Verify crashed:', err);
  process.exit(1);
});
