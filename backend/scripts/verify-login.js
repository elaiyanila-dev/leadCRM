require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');
const { verifyPassword, normalizeEmail } = require('../lib/auth');

const EMAIL = process.argv[2] || 'lokoapi@gmail.com';
const PASSWORD = process.argv[3] || 'passowrd';

(async () => {
  const normalized = normalizeEmail(EMAIL);
  console.log(`\nLooking up email: "${EMAIL}"  → normalized: "${normalized}"`);

  const { data: byExact, error: e1 } = await supabase
    .from('crm_users').select('*').eq('email', normalized).maybeSingle();
  if (e1) console.error('exact err:', e1.message);
  console.log('exact match:', byExact ? `${byExact.id} (${byExact.email})` : 'NONE');

  console.log('\nAll crm_users with "loko" in email:');
  const { data: ilike } = await supabase
    .from('crm_users').select('id, email, full_name, created_at').ilike('email', '%loko%');
  for (const u of ilike || []) console.log(' ', u);

  if (byExact) {
    const ok = verifyPassword(PASSWORD, byExact.password_hash);
    console.log(`\nverifyPassword("${PASSWORD}", stored_hash) → ${ok}`);
    console.log('stored_hash prefix:', String(byExact.password_hash || '').slice(0, 40), '...');
  }

  process.exit(0);
})();
