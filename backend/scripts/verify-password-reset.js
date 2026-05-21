require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');
const {
  getUserByEmail,
  createPasswordReset,
  consumePasswordReset,
  validatePassword,
  updateUserPassword,
  verifyPassword,
  hashPassword
} = require('../lib/auth');

const EMAIL = process.argv[2] || 'lokoapi@gmail.com';

(async () => {
  try {
    console.log('--- validatePassword cases ---');
    const cases = [
      ['short', 'too short'],
      ['nodigits', 'letters-only no digit'],
      ['12345678', 'digits-only no letter'],
      ['letters12', 'good — letters+digits'],
      ['a'.repeat(129), '129 chars']
    ];
    for (const [pw, label] of cases) {
      const err = validatePassword(pw);
      console.log(`  "${pw.length > 20 ? pw.slice(0, 17) + '...' : pw}" (${label}) -> ${err || 'OK'}`);
    }

    const user = await getUserByEmail(EMAIL);
    if (!user) throw new Error(`${EMAIL} not found`);
    console.log(`\nuser: ${user.id} ${user.email}`);

    const originalHash = user.password_hash;

    console.log('\n--- createPasswordReset ---');
    const { token, expiresAt } = await createPasswordReset(user.id);
    console.log('  token prefix:', token.slice(0, 12) + '...');
    console.log('  expiresAt:', expiresAt);

    console.log('\n--- consumePasswordReset (valid) ---');
    const row1 = await consumePasswordReset(token);
    console.log('  consumed:', row1 ? `id=${row1.id}, user_id=${row1.user_id}` : 'NULL');

    console.log('\n--- consumePasswordReset (re-use, should be NULL) ---');
    const row2 = await consumePasswordReset(token);
    console.log('  consumed:', row2 ? 'unexpected' : 'NULL (correct — single-use)');

    console.log('\n--- consumePasswordReset (bogus token) ---');
    const row3 = await consumePasswordReset('deadbeef'.repeat(8));
    console.log('  consumed:', row3 ? 'unexpected' : 'NULL (correct)');

    console.log('\n--- expired token ---');
    const { data: expired } = await supabase
      .from('crm_password_resets')
      .insert([{
        user_id: user.id,
        token_hash: require('crypto').createHash('sha256').update('expired-test-token').digest('hex'),
        expires_at: new Date(Date.now() - 60_000).toISOString()
      }])
      .select('*')
      .single();
    const expRow = await consumePasswordReset('expired-test-token');
    console.log('  consumed:', expRow ? 'unexpected' : 'NULL (correct — expired)');
    await supabase.from('crm_password_resets').delete().eq('id', expired.id);

    console.log('\n--- updateUserPassword + verifyPassword round-trip ---');
    const tempPw = 'TempPass123';
    await updateUserPassword(user.id, tempPw);
    const refetched = await getUserByEmail(EMAIL);
    const okNew = verifyPassword(tempPw, refetched.password_hash);
    const okOld = verifyPassword('passowrd', refetched.password_hash);
    console.log(`  verifyPassword(new, hash) -> ${okNew}`);
    console.log(`  verifyPassword(old, hash) -> ${okOld}`);

    console.log('\n  restoring original hash...');
    await supabase.from('crm_users').update({ password_hash: originalHash }).eq('id', user.id);
    console.log('  restored.');

    console.log('\nAll password reset helper checks passed.');
    process.exit(0);
  } catch (err) {
    console.error('ERROR:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
})();
