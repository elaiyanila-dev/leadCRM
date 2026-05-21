// Verifies RLS is enabled correctly:
//   - service_role key (backend) can still read every tenant table
//   - anon key gets denied on every tenant table
//
// Run AFTER applying backend/sql/setup-rls.sql in Supabase.

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim();
const SERVICE_KEY = String(process.env.SUPABASE_KEY || '').trim();

function readFrontendAnonKey() {
  const envPath = path.join(__dirname, '..', '..', 'frontend', '.env');
  if (!fs.existsSync(envPath)) return '';
  const text = fs.readFileSync(envPath, 'utf8');
  const match = text.match(/^VITE_SUPABASE_KEY=(.+)$/m);
  return match ? match[1].trim() : '';
}

const ANON_KEY = readFrontendAnonKey();

const TABLES = [
  'clients',
  'leads',
  'messages',
  'crm_users',
  'client_memberships',
  'crm_sessions',
  'crm_password_resets',
  'client_fb_pages'
];

(async () => {
  console.log('--- verify-rls ---');
  if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error('Missing SUPABASE_URL or SUPABASE_KEY.');
    process.exit(1);
  }
  if (!ANON_KEY) {
    console.error('Missing VITE_SUPABASE_KEY in frontend/.env — anon-side test cannot run.');
    process.exit(1);
  }

  const service = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });

  let pass = 0, fail = 0;
  const check = (label, ok, info = '') => {
    if (ok) { console.log(`  ✅ ${label} ${info}`); pass++; }
    else { console.log(`  ❌ ${label} ${info}`); fail++; }
  };

  console.log('\n[1] Service role should still see every table:');
  for (const t of TABLES) {
    const { error, count } = await service.from(t).select('*', { count: 'exact', head: true });
    check(`service_role can SELECT ${t}`, !error, error ? `(error: ${error.message})` : `(${count} rows)`);
  }

  console.log('\n[1b] RLS flag should be ON for every tenant table:');
  const { data: rlsState, error: rpcError } = await service.rpc('leadcrm_rls_state');
  if (rpcError) {
    check('RPC leadcrm_rls_state callable', false, `(${rpcError.message} — did you apply setup-rls.sql?)`);
  } else {
    const stateMap = Object.fromEntries((rlsState || []).map((r) => [r.table_name, r]));
    for (const t of TABLES) {
      const row = stateMap[t];
      const ok = Boolean(row?.rls_enabled);
      check(`RLS enabled on ${t}`, ok, row ? `(forced=${row.rls_forced})` : '(table not in pg_class result)');
    }
  }

  console.log('\n[2] Anon key should be denied (empty result or explicit error):');
  for (const t of TABLES) {
    const { data, error } = await anon.from(t).select('*').limit(1);
    const denied = Boolean(error) || (Array.isArray(data) && data.length === 0);
    check(`anon blocked on ${t}`, denied, error ? `(rejected: ${error.message.slice(0, 80)})` : '(0 rows — RLS implicit deny)');
  }

  console.log(`\n${fail === 0 ? '✅' : '❌'} ${pass} pass / ${fail} fail`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((err) => {
  console.error('Verify crashed:', err.message);
  process.exit(1);
});
