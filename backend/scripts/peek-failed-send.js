require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');

(async () => {
  const { data, error } = await supabase
    .from('messages')
    .select('id, lead_id, client_id, direction, body, agent_name, whatsapp_status, whatsapp_error, whatsapp_raw_payload, created_at')
    .eq('direction', 'out')
    .eq('whatsapp_status', 'failed')
    .order('created_at', { ascending: false })
    .limit(5);

  if (error) { console.error('err:', error.message); process.exit(1); }

  for (const m of data) {
    console.log('────────────────────────────────────────');
    console.log(`created_at:   ${m.created_at}`);
    console.log(`body:         "${m.body}"`);
    console.log(`agent_name:   ${m.agent_name}`);
    console.log(`whatsapp_error: ${m.whatsapp_error}`);
    console.log(`raw_payload:\n${JSON.stringify(m.whatsapp_raw_payload, null, 2)}`);
  }
  process.exit(0);
})();
