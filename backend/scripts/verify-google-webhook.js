require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');
const axios = require('axios');

const PORT = Number(process.env.PORT || 3010);
const BASE = `http://localhost:${PORT}`;
const PROBE_KEY = 'probe-google-key-' + Date.now();

async function fetchAnyClient() {
  const { data } = await supabase
    .from('clients')
    .select('id, name, form_slug, google_webhook_key')
    .not('form_slug', 'is', null)
    .limit(1)
    .maybeSingle();
  return data;
}

async function setKey(clientId, key) {
  const { error } = await supabase.from('clients').update({ google_webhook_key: key }).eq('id', clientId);
  if (error) throw error;
}

async function deleteTestLeads(clientId) {
  const { data: leads } = await supabase
    .from('leads')
    .select('id')
    .eq('client_id', clientId)
    .ilike('name', '%GoogleProbe%');
  if (leads?.length) {
    for (const l of leads) {
      await supabase.from('messages').delete().eq('lead_id', l.id);
      await supabase.from('leads').delete().eq('id', l.id);
    }
  }
}

function buildPayload({ key, name = 'GoogleProbe', phone = '0000000099', email = 'probe@example.com', isTest = false, leadId = null }) {
  return {
    google_key: key,
    lead_id: leadId || `probe-${Date.now()}`,
    form_id: 'test-form',
    campaign_id: 'test-campaign',
    is_test: isTest,
    user_column_data: [
      { column_id: 'FULL_NAME', string_value: name },
      { column_id: 'PHONE_NUMBER', string_value: phone },
      { column_id: 'EMAIL', string_value: email }
    ]
  };
}

(async () => {
  console.log('--- verify-google-webhook ---');
  console.log(`Backend: ${BASE}`);

  const client = await fetchAnyClient();
  if (!client) {
    console.error('No client with a form_slug found. Pick one with a slug first.');
    process.exit(1);
  }

  const originalKey = client.google_webhook_key;
  console.log(`Using client ${client.name} (slug=${client.form_slug}).`);

  try {
    await setKey(client.id, PROBE_KEY);

    let pass = 0, fail = 0;
    const check = (label, ok, info = '') => {
      if (ok) { console.log(`  ✅ ${label} ${info}`); pass++; }
      else { console.log(`  ❌ ${label} ${info}`); fail++; }
    };

    // 1. Wrong key → 401
    try {
      const r = await axios.post(`${BASE}/webhook/google/${client.form_slug}`, buildPayload({ key: 'WRONG-KEY' }), { validateStatus: () => true });
      check('Wrong key rejected with 401', r.status === 401, `(got ${r.status})`);
    } catch (e) { check('Wrong key rejected with 401', false, e.message); }

    // 2. Unknown slug → 404
    try {
      const r = await axios.post(`${BASE}/webhook/google/__nonexistent-slug__`, buildPayload({ key: PROBE_KEY }), { validateStatus: () => true });
      check('Unknown slug → 404', r.status === 404, `(got ${r.status})`);
    } catch (e) { check('Unknown slug → 404', false, e.message); }

    // 3. is_test → 200 ok+test, no lead inserted
    try {
      const r = await axios.post(`${BASE}/webhook/google/${client.form_slug}`, buildPayload({ key: PROBE_KEY, isTest: true, name: 'GoogleProbe-test' }), { validateStatus: () => true });
      check('is_test=true → 200 with no lead', r.status === 200 && r.data?.test === true, `(status=${r.status} body=${JSON.stringify(r.data)})`);
    } catch (e) { check('is_test=true → 200 with no lead', false, e.message); }

    // 4. Real lead → 200 ok, lead inserted with source='google'
    let createdLeadId = null;
    try {
      const r = await axios.post(`${BASE}/webhook/google/${client.form_slug}`, buildPayload({ key: PROBE_KEY, name: 'GoogleProbe-real' }), { validateStatus: () => true });
      createdLeadId = r.data?.lead_id;
      check('Valid lead → 200 + lead_id', r.status === 200 && Boolean(createdLeadId), `(status=${r.status})`);

      if (createdLeadId) {
        const { data: row } = await supabase.from('leads').select('source, name, phone').eq('id', createdLeadId).maybeSingle();
        check('Lead row has source=google', row?.source === 'google', `(source=${row?.source})`);
        check('Lead row name+phone parsed', row?.name === 'GoogleProbe-real' && row?.phone === '0000000099', `(name=${row?.name}, phone=${row?.phone})`);
      }
    } catch (e) { check('Valid lead → 200 + lead_id', false, e.message); }

    // 5. Same lead_id replay → deduped
    try {
      const sameLeadId = `probe-dedupe-${Date.now()}`;
      const first = await axios.post(`${BASE}/webhook/google/${client.form_slug}`, buildPayload({ key: PROBE_KEY, name: 'GoogleProbe-dedupe', leadId: sameLeadId }), { validateStatus: () => true });
      const second = await axios.post(`${BASE}/webhook/google/${client.form_slug}`, buildPayload({ key: PROBE_KEY, name: 'GoogleProbe-dedupe', leadId: sameLeadId }), { validateStatus: () => true });
      check('Replay deduped', second.status === 200 && second.data?.deduped === true, `(first.lead_id=${first.data?.lead_id} second.body=${JSON.stringify(second.data)})`);
    } catch (e) { check('Replay deduped', false, e.message); }

    console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} pass / ${fail} fail`);
    process.exitCode = fail === 0 ? 0 : 1;
  } finally {
    await setKey(client.id, originalKey || null).catch(() => {});
    await deleteTestLeads(client.id).catch(() => {});
    console.log('Cleanup done.');
  }
})().catch((err) => {
  console.error('Verify crashed:', err);
  process.exit(1);
});
