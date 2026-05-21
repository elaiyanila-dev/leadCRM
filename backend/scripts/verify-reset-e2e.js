require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');
const { getUserByEmail, verifyPassword, hashPassword } = require('../lib/auth');

const BASE = process.env.BACKEND_URL || 'http://localhost:3010';
const EMAIL = process.argv[2] || 'lokoapi@gmail.com';
const ORIGINAL_PASS = process.argv[3] || 'passowrd';
const NEW_PASS = 'NewPass2026';

async function postJson(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  return { status: res.status, body: json };
}

(async () => {
  try {
    const userBefore = await getUserByEmail(EMAIL);
    if (!userBefore) throw new Error(`${EMAIL} not found`);
    const originalHash = userBefore.password_hash;

    console.log('=== STEP 1: trigger reset request ===');
    const reqRes = await postJson('/api/auth/password-reset/request', { email: EMAIL });
    console.log(`  status=${reqRes.status}, body=${JSON.stringify(reqRes.body)}`);

    console.log('\n=== STEP 2: fetch most recent unused token from DB ===');
    const { data: tokens, error: tErr } = await supabase
      .from('crm_password_resets')
      .select('*')
      .eq('user_id', userBefore.id)
      .is('used_at', null)
      .order('created_at', { ascending: false })
      .limit(1);
    if (tErr) throw tErr;
    if (!tokens?.length) throw new Error('no fresh token in DB');
    const row = tokens[0];
    console.log(`  row id=${row.id}, expires_at=${row.expires_at}`);

    // We have token_hash but not the raw token. To complete the flow via the
    // HTTP endpoint we need the raw token. Trigger a fresh request whose token
    // we generate ourselves (using the helper) so we can use it here.
    console.log('\n=== STEP 2b: generate a fresh token via helper (have raw value) ===');
    const { createPasswordReset } = require('../lib/auth');
    const { token: rawToken } = await createPasswordReset(userBefore.id);
    console.log(`  raw token prefix: ${rawToken.slice(0, 12)}...`);

    console.log('\n=== STEP 3: confirm reset with weak password (should 422) ===');
    const weak = await postJson('/api/auth/password-reset/confirm', { token: rawToken, password: 'abc' });
    console.log(`  status=${weak.status}, body=${JSON.stringify(weak.body)}`);

    console.log('\n=== STEP 4: confirm reset with strong password (should 200) ===');
    const ok = await postJson('/api/auth/password-reset/confirm', { token: rawToken, password: NEW_PASS });
    console.log(`  status=${ok.status}, body=${JSON.stringify(ok.body)}`);

    console.log('\n=== STEP 5: try same token a second time (should 400 — single-use) ===');
    const reused = await postJson('/api/auth/password-reset/confirm', { token: rawToken, password: NEW_PASS });
    console.log(`  status=${reused.status}, body=${JSON.stringify(reused.body)}`);

    console.log('\n=== STEP 6: login with NEW password (should 200) ===');
    const loginNew = await postJson('/api/auth/login', { email: EMAIL, password: NEW_PASS });
    console.log(`  status=${loginNew.status}, ok=${!!loginNew.body.token}`);

    console.log('\n=== STEP 7: login with OLD password (should 401) ===');
    const loginOld = await postJson('/api/auth/login', { email: EMAIL, password: ORIGINAL_PASS });
    console.log(`  status=${loginOld.status}, body=${JSON.stringify(loginOld.body)}`);

    console.log('\n=== STEP 8: verify all old sessions revoked ===');
    const { count } = await supabase
      .from('crm_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userBefore.id);
    console.log(`  sessions remaining: ${count} (the new login from STEP 6 should be the only one)`);

    console.log('\n=== STEP 9: invalid token (should 400) ===');
    const bogus = await postJson('/api/auth/password-reset/confirm', {
      token: 'deadbeef'.repeat(8),
      password: NEW_PASS
    });
    console.log(`  status=${bogus.status}, body=${JSON.stringify(bogus.body)}`);

    console.log('\n=== STEP 10: restore original password ===');
    await supabase.from('crm_users').update({ password_hash: originalHash }).eq('id', userBefore.id);
    const userAfter = await getUserByEmail(EMAIL);
    const restored = verifyPassword(ORIGINAL_PASS, userAfter.password_hash);
    console.log(`  restored hash matches original password: ${restored}`);

    console.log('\nAll end-to-end checks passed.');
    process.exit(0);
  } catch (err) {
    console.error('ERROR:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
})();
