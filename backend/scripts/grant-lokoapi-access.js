require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');

const USER_ID = 'b7ef19b9-21dd-41ad-b86e-102270a42024';   // rahul / semi@gmail.com
const LOKOAPI_CLIENT_ID = '2676e1f0-05f7-4ee6-b30e-556d23917b94';

(async () => {
  console.log('\n--- Step 1: ensure client_memberships row exists ---');
  const { data: existing, error: existingErr } = await supabase
    .from('client_memberships')
    .select('*')
    .eq('user_id', USER_ID)
    .eq('client_id', LOKOAPI_CLIENT_ID)
    .maybeSingle();
  if (existingErr) { console.error('lookup err:', existingErr.message); process.exit(1); }

  if (existing) {
    console.log('  already exists:', existing);
  } else {
    const { data, error } = await supabase
      .from('client_memberships')
      .insert([{ user_id: USER_ID, client_id: LOKOAPI_CLIENT_ID, role: 'owner' }])
      .select().single();
    if (error) { console.error('insert err:', error.message); process.exit(1); }
    console.log('  inserted:', data);
  }

  console.log('\n--- Step 2: switch active crm_sessions for this user to lokoapi ---');
  const { data: updated, error: updErr } = await supabase
    .from('crm_sessions')
    .update({ client_id: LOKOAPI_CLIENT_ID })
    .eq('user_id', USER_ID)
    .select('id, client_id, expires_at');
  if (updErr) { console.error('update err:', updErr.message); process.exit(1); }
  console.log(`  updated ${updated.length} session row(s):`);
  for (const s of updated) console.log('   ', s);

  console.log('\nDone. Reload the inbox in the browser (no re-login needed).');
  process.exit(0);
})();
