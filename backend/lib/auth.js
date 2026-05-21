const crypto = require('crypto');
const supabase = require('./supabase');

const PASSWORD_ITERATIONS = 210000;
const PASSWORD_KEY_LENGTH = 32;
const PASSWORD_DIGEST = 'sha256';
const SESSION_TTL_DAYS = Number(process.env.CRM_SESSION_TTL_DAYS || 30);

function cleanText(value) {
  return String(value || '').trim();
}

function normalizeEmail(value) {
  return cleanText(value).toLowerCase();
}

function slugifyValue(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function validatePassword(password) {
  const value = String(password || '');
  if (value.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (value.length > 128) {
    return 'Password must be no more than 128 characters.';
  }
  if (!/[A-Za-z]/.test(value)) {
    return 'Password must contain at least one letter.';
  }
  if (!/\d/.test(value)) {
    return 'Password must contain at least one number.';
  }
  return null;
}

const PASSWORD_RESET_TTL_MINUTES = Number(process.env.PASSWORD_RESET_TTL_MINUTES || 30);

async function createPasswordReset(userId) {
  if (!userId) throw new Error('userId required');

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000).toISOString();

  const { error } = await supabase
    .from('crm_password_resets')
    .insert([{
      user_id: userId,
      token_hash: hashToken(token),
      expires_at: expiresAt
    }]);

  if (error) {
    throw new Error(`Password reset create failed: ${error.message}`);
  }

  return { token, expiresAt };
}

async function consumePasswordReset(token) {
  const sessionToken = String(token || '').trim();
  if (!sessionToken) return null;

  const { data, error } = await supabase
    .from('crm_password_resets')
    .select('*')
    .eq('token_hash', hashToken(sessionToken))
    .maybeSingle();

  if (error) {
    throw new Error(`Password reset lookup failed: ${error.message}`);
  }

  if (!data) return null;
  if (data.used_at) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) return null;

  const { error: updateError } = await supabase
    .from('crm_password_resets')
    .update({ used_at: new Date().toISOString() })
    .eq('id', data.id)
    .is('used_at', null);

  if (updateError) {
    throw new Error(`Password reset consume failed: ${updateError.message}`);
  }

  return data;
}

async function deleteUserSessions(userId) {
  if (!userId) return 0;
  const { data, error } = await supabase
    .from('crm_sessions')
    .delete()
    .eq('user_id', userId)
    .select('id');
  if (error) throw new Error(`Bulk session delete failed: ${error.message}`);
  return Array.isArray(data) ? data.length : 0;
}

async function updateUserPassword(userId, newPassword) {
  if (!userId) throw new Error('userId required');
  const { error } = await supabase
    .from('crm_users')
    .update({ password_hash: hashPassword(newPassword) })
    .eq('id', userId);
  if (error) throw new Error(`Password update failed: ${error.message}`);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derivedKey = crypto
    .pbkdf2Sync(String(password), salt, PASSWORD_ITERATIONS, PASSWORD_KEY_LENGTH, PASSWORD_DIGEST)
    .toString('hex');

  return `pbkdf2_${PASSWORD_DIGEST}$${PASSWORD_ITERATIONS}$${salt}$${derivedKey}`;
}

function verifyPassword(password, storedHash) {
  const [scheme, iterationsRaw, salt, expectedHash] = String(storedHash || '').split('$');
  if (!scheme || !iterationsRaw || !salt || !expectedHash) return false;

  const digest = scheme.replace('pbkdf2_', '') || PASSWORD_DIGEST;
  const iterations = Number(iterationsRaw);
  if (!Number.isFinite(iterations) || iterations <= 0) return false;

  const derivedKey = crypto
    .pbkdf2Sync(String(password), salt, iterations, PASSWORD_KEY_LENGTH, digest)
    .toString('hex');

  const actual = Buffer.from(derivedKey, 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;

  return crypto.timingSafeEqual(actual, expected);
}

function createSessionToken() {
  return crypto.randomBytes(48).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function getTokenFromRequest(req) {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) return '';
  return header.slice(7).trim();
}

function serializeClient(client = {}) {
  return {
    id: client.id,
    name: cleanText(client.business_name || client.name) || 'Client',
    formSlug: cleanText(client.form_slug),
    whatsappNumber: cleanText(client.wa_business_number)
  };
}

function serializeUser(user = {}) {
  return {
    id: user.id,
    fullName: user.full_name || '',
    email: user.email || ''
  };
}

async function getUserByEmail(email) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail) return null;

  const { data, error } = await supabase
    .from('crm_users')
    .select('*')
    .eq('email', normalizedEmail)
    .maybeSingle();

  if (error) {
    throw new Error(`User lookup failed: ${error.message}`);
  }

  return data;
}

async function getUserById(userId) {
  if (!userId) return null;

  const { data, error } = await supabase
    .from('crm_users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`User lookup failed: ${error.message}`);
  }

  return data;
}

async function getMembershipsByUserId(userId) {
  if (!userId) return [];

  const { data: memberships, error: membershipError } = await supabase
    .from('client_memberships')
    .select('client_id, role')
    .eq('user_id', userId);

  if (membershipError) {
    throw new Error(`Membership lookup failed: ${membershipError.message}`);
  }

  if (!memberships?.length) return [];

  const clientIds = memberships.map((membership) => membership.client_id).filter(Boolean);
  if (!clientIds.length) return [];

  const { data: clients, error: clientError } = await supabase
    .from('clients')
    .select('*')
    .in('id', clientIds);

  if (clientError) {
    throw new Error(`Client lookup failed: ${clientError.message}`);
  }

  const clientMap = new Map((clients || []).map((client) => [client.id, client]));

  return memberships
    .map((membership) => ({
      client_id: membership.client_id,
      role: membership.role || 'member',
      client: clientMap.get(membership.client_id) || null
    }))
    .filter((membership) => membership.client);
}

async function getLeadByIdForClient(leadId, clientId) {
  if (!leadId || !clientId) return null;

  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .eq('id', leadId)
    .eq('client_id', clientId)
    .maybeSingle();

  if (error) {
    throw new Error(`Lead lookup failed: ${error.message}`);
  }

  return data;
}

async function createSession({ userId, clientId }) {
  const token = createSessionToken();
  const expiresAt = new Date(Date.now() + (SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)).toISOString();

  const { data, error } = await supabase
    .from('crm_sessions')
    .insert([{
      user_id: userId,
      client_id: clientId,
      token_hash: hashToken(token),
      expires_at: expiresAt
    }])
    .select('*')
    .single();

  if (error) {
    throw new Error(`Session creation failed: ${error.message}`);
  }

  return { token, session: data };
}

async function getSessionByToken(token) {
  const sessionToken = String(token || '').trim();
  if (!sessionToken) return null;

  const { data, error } = await supabase
    .from('crm_sessions')
    .select('*')
    .eq('token_hash', hashToken(sessionToken))
    .maybeSingle();

  if (error) {
    throw new Error(`Session lookup failed: ${error.message}`);
  }

  if (!data) return null;

  if (new Date(data.expires_at).getTime() <= Date.now()) {
    await supabase.from('crm_sessions').delete().eq('id', data.id);
    return null;
  }

  return data;
}

async function deleteSessionByToken(token) {
  const sessionToken = String(token || '').trim();
  if (!sessionToken) return;

  await supabase
    .from('crm_sessions')
    .delete()
    .eq('token_hash', hashToken(sessionToken));
}

async function listSessionsForUser(userId) {
  if (!userId) return [];

  const nowIso = new Date().toISOString();

  const { data: sessions, error } = await supabase
    .from('crm_sessions')
    .select('id, client_id, created_at, last_seen_at, expires_at')
    .eq('user_id', userId)
    .gt('expires_at', nowIso)
    .order('last_seen_at', { ascending: false });

  if (error) {
    throw new Error(`Session list failed: ${error.message}`);
  }

  if (!sessions?.length) return [];

  const clientIds = [...new Set(sessions.map((s) => s.client_id).filter(Boolean))];
  let clientMap = new Map();

  if (clientIds.length) {
    const { data: clients, error: clientError } = await supabase
      .from('clients')
      .select('id, name')
      .in('id', clientIds);

    if (clientError) {
      throw new Error(`Client lookup failed: ${clientError.message}`);
    }

    clientMap = new Map((clients || []).map((c) => [c.id, c]));
  }

  return sessions.map((s) => {
    const client = clientMap.get(s.client_id);
    return {
      id: s.id,
      clientId: s.client_id,
      clientName: cleanText(client?.name) || 'Client',
      createdAt: s.created_at,
      lastSeenAt: s.last_seen_at,
      expiresAt: s.expires_at
    };
  });
}

async function deleteSessionById(userId, sessionId) {
  if (!userId || !sessionId) return false;

  const { data, error } = await supabase
    .from('crm_sessions')
    .delete()
    .eq('id', sessionId)
    .eq('user_id', userId)
    .select('id');

  if (error) {
    throw new Error(`Session delete failed: ${error.message}`);
  }

  return Array.isArray(data) && data.length > 0;
}

async function deleteOtherSessions(userId, keepSessionId) {
  if (!userId) return 0;

  let query = supabase
    .from('crm_sessions')
    .delete()
    .eq('user_id', userId);

  if (keepSessionId) {
    query = query.neq('id', keepSessionId);
  }

  const { data, error } = await query.select('id');

  if (error) {
    throw new Error(`Bulk session delete failed: ${error.message}`);
  }

  return Array.isArray(data) ? data.length : 0;
}

async function touchSession(sessionId) {
  if (!sessionId) return;

  await supabase
    .from('crm_sessions')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', sessionId);
}

async function buildAuthPayload({ user, session }) {
  const memberships = await getMembershipsByUserId(user.id);
  const activeMembership = memberships.find((membership) => membership.client_id === session.client_id) || memberships[0] || null;

  if (!activeMembership) {
    return {
      user: serializeUser(user),
      activeClient: null,
      memberships: []
    };
  }

  if (activeMembership.client_id !== session.client_id && session.id) {
    await supabase
      .from('crm_sessions')
      .update({ client_id: activeMembership.client_id })
      .eq('id', session.id);
  }

  return {
    user: serializeUser(user),
    activeClient: serializeClient(activeMembership.client),
    memberships: memberships.map((membership) => ({
      role: membership.role,
      client: serializeClient(membership.client)
    }))
  };
}

async function readAuthFromRequest(req) {
  const token = getTokenFromRequest(req);
  if (!token) return null;

  const session = await getSessionByToken(token);
  if (!session) return null;

  const user = await getUserById(session.user_id);
  if (!user) return null;

  const memberships = await getMembershipsByUserId(user.id);
  const activeMembership = memberships.find((membership) => membership.client_id === session.client_id) || memberships[0] || null;
  if (!activeMembership) return null;

  if (activeMembership.client_id !== session.client_id) {
    await supabase
      .from('crm_sessions')
      .update({ client_id: activeMembership.client_id })
      .eq('id', session.id);
  }

  touchSession(session.id).catch((error) => {
    console.error('Session touch failed:', error.message);
  });

  return {
    token,
    sessionId: session.id,
    user,
    clientId: activeMembership.client_id,
    client: activeMembership.client,
    role: activeMembership.role,
    memberships
  };
}

async function requireAuth(req, res, next) {
  try {
    const auth = await readAuthFromRequest(req);
    if (!auth) {
      return res.status(401).json({ error: 'Please log in to continue.' });
    }

    req.auth = auth;
    next();
  } catch (error) {
    console.error('Auth error:', error.message);
    res.status(500).json({ error: 'Authentication failed.' });
  }
}

async function optionalAuth(req, _res, next) {
  try {
    const auth = await readAuthFromRequest(req);
    if (auth) {
      req.auth = auth;
    }
  } catch (error) {
    console.error('Optional auth error:', error.message);
  }

  next();
}

async function generateUniqueFormSlug(seedValue) {
  const baseSlug = slugifyValue(seedValue) || 'client';
  let nextSlug = baseSlug;
  let suffix = 2;

  for (;;) {
    const { data, error } = await supabase
      .from('clients')
      .select('id')
      .eq('form_slug', nextSlug)
      .maybeSingle();

    if (error) {
      throw new Error(`Slug lookup failed: ${error.message}`);
    }

    if (!data) return nextSlug;

    nextSlug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }
}

module.exports = {
  buildAuthPayload,
  consumePasswordReset,
  createPasswordReset,
  createSession,
  deleteOtherSessions,
  deleteSessionById,
  deleteSessionByToken,
  deleteUserSessions,
  generateUniqueFormSlug,
  getLeadByIdForClient,
  getMembershipsByUserId,
  getTokenFromRequest,
  getUserByEmail,
  hashPassword,
  listSessionsForUser,
  normalizeEmail,
  optionalAuth,
  requireAuth,
  serializeClient,
  serializeUser,
  slugifyValue,
  updateUserPassword,
  validatePassword,
  verifyPassword
};
