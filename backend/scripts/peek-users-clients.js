require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../lib/supabase');

(async () => {
  console.log('\n=== CLIENTS (full row, first 10) ===\n');
  const { data: clients, error: cErr } = await supabase
    .from('clients')
    .select('*')
    .limit(10);
  if (cErr) console.error('clients err:', cErr.message);
  else for (const c of clients) console.log(JSON.stringify(c, null, 2), '\n---');

  console.log('\n=== USERS (full row, first 20) ===\n');
  const { data: users, error: uErr } = await supabase
    .from('users')
    .select('*')
    .limit(20);
  if (uErr) {
    console.error('users err:', uErr.message);
    console.log('\n(trying common alt table names)\n');
    for (const t of ['app_users', 'profiles', 'accounts', 'auth_users']) {
      const { data, error } = await supabase.from(t).select('*').limit(5);
      if (!error) {
        console.log(`Table "${t}" exists. First rows:`);
        for (const r of data) console.log(JSON.stringify(r, null, 2), '\n---');
      }
    }
  } else {
    for (const u of users) console.log(JSON.stringify(u, null, 2), '\n---');
  }

  process.exit(0);
})();
