require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');

const TARGET_PHONE = process.argv[2] || '919363050586';

(async () => {
  console.log(`\n=== Looking for inbound from ${TARGET_PHONE} ===\n`);

  const { data: leads, error: leadErr } = await supabase
    .from('leads')
    .select('id, client_id, name, phone, source, created_at')
    .order('created_at', { ascending: false })
    .limit(20);

  if (leadErr) {
    console.error('leads query failed:', leadErr.message);
  } else {
    console.log(`Latest ${leads.length} leads (most recent first):`);
    for (const l of leads) {
      const flag = String(l.phone).includes(TARGET_PHONE.slice(-10)) ? ' <-- MATCH' : '';
      console.log(`  ${l.created_at}  client=${l.client_id}  phone=${l.phone}  name="${l.name}"  source=${l.source}${flag}`);
    }
  }

  const { data: msgs, error: msgErr } = await supabase
    .from('messages')
    .select('id, lead_id, client_id, direction, body, agent_name, whatsapp_status, whatsapp_message_id, created_at')
    .order('created_at', { ascending: false })
    .limit(20);

  if (msgErr) {
    console.error('messages query failed:', msgErr.message);
  } else {
    console.log(`\nLatest ${msgs.length} messages (most recent first):`);
    for (const m of msgs) {
      console.log(`  ${m.created_at}  ${m.direction.padEnd(3)}  client=${m.client_id}  lead=${m.lead_id}  status=${m.whatsapp_status || '-'}  body="${String(m.body || '').slice(0, 60)}"`);
    }
  }

  const { data: clients, error: clientErr } = await supabase
    .from('clients')
    .select('id, business_name, wa_phone_id')
    .limit(20);

  if (clientErr) {
    console.error('clients query failed:', clientErr.message);
  } else {
    console.log(`\nClients (id -> business / wa_phone_id):`);
    for (const c of clients) {
      console.log(`  ${c.id}  ${c.business_name}  wa_phone_id=${c.wa_phone_id || '-'}`);
    }
  }

  process.exit(0);
})();
