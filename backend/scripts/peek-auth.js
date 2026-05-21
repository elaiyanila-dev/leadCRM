require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');

(async () => {
  console.log('\n=== crm_users ===\n');
  const { data: users, error: uErr } = await supabase
    .from('crm_users').select('id, email, full_name, created_at').limit(20);
  if (uErr) console.error('crm_users err:', uErr.message);
  else for (const u of users) console.log(u);

  console.log('\n=== client_memberships ===\n');
  const { data: m, error: mErr } = await supabase
    .from('client_memberships').select('*').limit(50);
  if (mErr) console.error('memberships err:', mErr.message);
  else for (const r of m) console.log(r);

  console.log('\n=== crm_sessions (active, not expired) ===\n');
  const { data: s, error: sErr } = await supabase
    .from('crm_sessions').select('id, user_id, client_id, expires_at, last_seen_at')
    .order('last_seen_at', { ascending: false }).limit(10);
  if (sErr) console.error('sessions err:', sErr.message);
  else for (const r of s) console.log(r);

  process.exit(0);
})();
