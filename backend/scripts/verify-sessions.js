require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const {
  listSessionsForUser,
  deleteSessionById,
  deleteOtherSessions,
  createSession,
  getUserByEmail
} = require('../lib/auth');

(async () => {
  try {
    const user = await getUserByEmail('lokoapi@gmail.com');
    if (!user) throw new Error('lokoapi@gmail.com not found');
    console.log('user:', user.id, user.email);

    const before = await listSessionsForUser(user.id);
    console.log(`existing sessions: ${before.length}`);
    if (before[0]) console.log('  sample:', before[0]);

    process.exit(0);
  } catch (err) {
    console.error('ERROR:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
})();
