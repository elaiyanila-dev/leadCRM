require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');
const { hashPassword } = require('../lib/auth');

const RAHUL_USER_ID = 'b7ef19b9-21dd-41ad-b86e-102270a42024';
const SEMI_CLIENT_ID = 'cb980921-81f6-4775-a2d3-349bf43dd4b9';
const LOKOAPI_CLIENT_ID = '2676e1f0-05f7-4ee6-b30e-556d23917b94';
const NEW_USER_EMAIL = 'lokoapi@gmail.com';
const NEW_USER_PASSWORD = process.argv[2];
const NEW_USER_FULL_NAME = 'Lokoapi Owner';

if (!NEW_USER_PASSWORD || NEW_USER_PASSWORD.length < 8) {
  console.error('Usage: node split-tenants.js <password-min-8-chars>');
  process.exit(1);
}

(async () => {
  console.log('\n--- Step 1: drop rahul→lokoapi membership ---');
  const { error: delErr, count: delCount } = await supabase
    .from('client_memberships')
    .delete({ count: 'exact' })
    .eq('user_id', RAHUL_USER_ID)
    .eq('client_id', LOKOAPI_CLIENT_ID);
  if (delErr) { console.error('  delete err:', delErr.message); process.exit(1); }
  console.log(`  deleted ${delCount} membership row(s)`);

  console.log('\n--- Step 2: pin rahul sessions back to semi ---');
  const { data: sUpd, error: sErr } = await supabase
    .from('crm_sessions')
    .update({ client_id: SEMI_CLIENT_ID })
    .eq('user_id', RAHUL_USER_ID)
    .select('id, client_id');
  if (sErr) { console.error('  session update err:', sErr.message); process.exit(1); }
  console.log(`  updated ${sUpd.length} session row(s) back to semi`);

  console.log('\n--- Step 3: ensure lokoapi user exists ---');
  const { data: existingUser, error: lookupErr } = await supabase
    .from('crm_users').select('*').eq('email', NEW_USER_EMAIL).maybeSingle();
  if (lookupErr) { console.error('  lookup err:', lookupErr.message); process.exit(1); }

  let lokoUser = existingUser;
  if (lokoUser) {
    console.log(`  already exists: ${lokoUser.id} (${lokoUser.email})`);
  } else {
    const { data, error } = await supabase
      .from('crm_users')
      .insert([{
        full_name: NEW_USER_FULL_NAME,
        email: NEW_USER_EMAIL,
        password_hash: hashPassword(NEW_USER_PASSWORD)
      }])
      .select('*').single();
    if (error) { console.error('  user insert err:', error.message); process.exit(1); }
    lokoUser = data;
    console.log(`  inserted user ${lokoUser.id} (${lokoUser.email})`);
  }

  console.log('\n--- Step 4: ensure (lokoUser → lokoapi client) membership ---');
  const { data: existingMem, error: memLookupErr } = await supabase
    .from('client_memberships').select('*')
    .eq('user_id', lokoUser.id).eq('client_id', LOKOAPI_CLIENT_ID).maybeSingle();
  if (memLookupErr) { console.error('  mem lookup err:', memLookupErr.message); process.exit(1); }

  if (existingMem) {
    console.log('  already exists:', existingMem);
  } else {
    const { data, error } = await supabase
      .from('client_memberships')
      .insert([{ user_id: lokoUser.id, client_id: LOKOAPI_CLIENT_ID, role: 'owner' }])
      .select().single();
    if (error) { console.error('  mem insert err:', error.message); process.exit(1); }
    console.log('  inserted membership:', data);
  }

  console.log('\n--- Step 5: fix trailing newline in lokoapi.form_slug ---');
  const { data: clientRow, error: cErr } = await supabase
    .from('clients').select('id, form_slug').eq('id', LOKOAPI_CLIENT_ID).maybeSingle();
  if (cErr) { console.error('  client lookup err:', cErr.message); process.exit(1); }
  if (clientRow && clientRow.form_slug !== clientRow.form_slug.trim()) {
    const cleaned = clientRow.form_slug.trim();
    const { error: uErr } = await supabase
      .from('clients').update({ form_slug: cleaned }).eq('id', LOKOAPI_CLIENT_ID);
    if (uErr) { console.error('  form_slug update err:', uErr.message); process.exit(1); }
    console.log(`  form_slug: "${clientRow.form_slug}" → "${cleaned}"`);
  } else {
    console.log('  form_slug already clean:', clientRow?.form_slug);
  }

  console.log('\nDone.');
  console.log(`  rahul (semi@gmail.com) → only semi`);
  console.log(`  ${lokoUser.email}      → only lokoapi (Test Client)`);
  console.log('\n  Log out of the current browser session and log in fresh');
  console.log('  to pick up the new tenant model.');
  process.exit(0);
})();
