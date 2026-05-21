const router = require('express').Router();
const supabase = require('../lib/supabase');
const {
  buildAuthPayload,
  consumePasswordReset,
  createPasswordReset,
  createSession,
  deleteOtherSessions,
  deleteSessionById,
  deleteSessionByToken,
  deleteUserSessions,
  generateUniqueFormSlug,
  getUserByEmail,
  hashPassword,
  listSessionsForUser,
  normalizeEmail,
  requireAuth,
  updateUserPassword,
  validatePassword,
  verifyPassword
} = require('../lib/auth');
const { sendPasswordResetEmail } = require('../lib/email');
const { createRateLimitMiddleware, resetRateLimit, rateLimitKey, getClientIp } = require('../lib/rate-limit');

const loginRateLimit = createRateLimitMiddleware({
  prefix: 'login',
  max: 5,
  windowSeconds: 15 * 60,
  message: 'Too many login attempts from this IP. Please wait before trying again.'
});

const signupRateLimit = createRateLimitMiddleware({
  prefix: 'signup',
  max: 3,
  windowSeconds: 60 * 60,
  message: 'Too many signups from this IP. Please wait before trying again.'
});

const passwordResetRequestRateLimit = createRateLimitMiddleware({
  prefix: 'pwreset-req',
  max: 5,
  windowSeconds: 60 * 60,
  message: 'Too many password reset requests from this IP. Please wait before trying again.'
});

const passwordResetConfirmRateLimit = createRateLimitMiddleware({
  prefix: 'pwreset-confirm',
  max: 10,
  windowSeconds: 15 * 60,
  message: 'Too many password reset attempts from this IP. Please wait before trying again.'
});

function getAuthRouteErrorMessage(error, fallbackMessage) {
  const rawMessage = String(error?.message || '').trim();
  if (!rawMessage) return fallbackMessage;

  if (/((relation|column).*(crm_users|client_memberships|crm_sessions).*(does not exist|not found)|could not find.*(crm_users|client_memberships|crm_sessions).*(schema cache)?)/i.test(rawMessage)) {
    return 'CRM auth setup is incomplete. Run backend/sql/setup-crm-auth.sql in the Supabase SQL Editor, then try again.';
  }

  if (/(permission denied|42501).*(crm_users|client_memberships|crm_sessions)/i.test(rawMessage)) {
    return 'CRM auth tables exist, but service_role is missing permissions. Re-run backend/sql/setup-crm-auth.sql in the Supabase SQL Editor, then try again.';
  }

  if (/((relation|column).*(form_slug|wa_business_number).*(does not exist|not found)|could not find.*(form_slug|wa_business_number).*(schema cache)?)/i.test(rawMessage)) {
    return 'Client lead-form setup is incomplete. Run backend/sql/setup-multi-client-form.sql in the Supabase SQL Editor, then try again.';
  }

  if (/(fetch failed|network|timed out|socket|connect|dns)/i.test(rawMessage)) {
    return 'The backend could not reach Supabase. Check SUPABASE_URL, SUPABASE_KEY, and network access, then try again.';
  }

  return fallbackMessage;
}

router.post('/signup', signupRateLimit, async (req, res) => {
  const {
    full_name: fullNameRaw,
    business_name: businessNameRaw,
    email: emailRaw,
    password,
    form_slug: requestedSlug,
    wa_business_number: waBusinessNumberRaw
  } = req.body || {};

  const fullName = String(fullNameRaw || '').trim();
  const businessName = String(businessNameRaw || '').trim();
  const email = normalizeEmail(emailRaw);
  const waBusinessNumber = String(waBusinessNumberRaw || '').replace(/\D/g, '') || null;

  if (!fullName || !businessName || !email || !password) {
    return res.status(422).json({ error: 'Full name, business name, email, and password are required.' });
  }

  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(422).json({ error: passwordError });
  }

  let user = null;
  let client = null;

  try {
    const existingUser = await getUserByEmail(email);
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const formSlug = await generateUniqueFormSlug(requestedSlug || businessName);

    const { data: createdUser, error: userError } = await supabase
      .from('crm_users')
      .insert([{
        full_name: fullName,
        email,
        password_hash: hashPassword(password)
      }])
      .select('*')
      .single();

    if (userError || !createdUser) {
      return res.status(500).json({ error: getAuthRouteErrorMessage(userError, 'Could not create user.') });
    }

    user = createdUser;

    const { data: createdClient, error: clientError } = await supabase
      .from('clients')
      .insert([{
        name: businessName,
        form_slug: formSlug,
        wa_business_number: waBusinessNumber
      }])
      .select('*')
      .single();

    if (clientError || !createdClient) {
      throw new Error(clientError?.message || 'Could not create client.');
    }

    client = createdClient;

    const { error: membershipError } = await supabase
      .from('client_memberships')
      .insert([{
        user_id: user.id,
        client_id: client.id,
        role: 'owner'
      }]);

    if (membershipError) {
      throw new Error(membershipError.message);
    }

    const { token, session } = await createSession({ userId: user.id, clientId: client.id });
    const payload = await buildAuthPayload({ user, session });

    res.status(201).json({
      token,
      ...payload
    });
  } catch (error) {
    console.error('Signup failed:', error);

    if (client?.id) {
      await supabase.from('clients').delete().eq('id', client.id);
    }

    if (user?.id) {
      await supabase.from('crm_users').delete().eq('id', user.id);
    }

    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not create your workspace right now.') });
  }
});

router.post('/login', loginRateLimit, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(422).json({ error: 'Email and password are required.' });
  }

  try {
    const user = await getUserByEmail(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (req.rateLimit?.key) {
      await resetRateLimit(req.rateLimit.key);
    }

    const payloadPreview = await buildAuthPayload({
      user,
      session: { client_id: req.body?.client_id || null }
    });

    const requestedClientId = String(req.body?.client_id || '').trim();
    const requestedMembership = payloadPreview.memberships.find((membership) => membership.client.id === requestedClientId);
    const activeClientId = requestedMembership?.client.id
      || payloadPreview.activeClient?.id
      || null;

    if (!activeClientId) {
      return res.status(403).json({ error: 'No client workspace is linked to this account yet.' });
    }

    const { token, session } = await createSession({ userId: user.id, clientId: activeClientId });
    const payload = await buildAuthPayload({ user, session });

    res.json({
      token,
      ...payload
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not log in right now.') });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const payload = await buildAuthPayload({
      user: req.auth.user,
      session: {
        id: req.auth.sessionId,
        client_id: req.auth.clientId
      }
    });

    res.json(payload);
  } catch (error) {
    console.error('Session lookup failed:', error);
    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not load your workspace.') });
  }
});

router.post('/switch-client', requireAuth, async (req, res) => {
  const nextClientId = String(req.body?.client_id || '').trim();
  if (!nextClientId) {
    return res.status(422).json({ error: 'client_id is required.' });
  }

  const membership = req.auth.memberships.find((item) => item.client_id === nextClientId);
  if (!membership) {
    return res.status(403).json({ error: 'You do not have access to that workspace.' });
  }

  const { error } = await supabase
    .from('crm_sessions')
    .update({ client_id: nextClientId })
    .eq('id', req.auth.sessionId);

  if (error) {
    return res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not switch workspace.') });
  }

  try {
    const payload = await buildAuthPayload({
      user: req.auth.user,
      session: {
        id: req.auth.sessionId,
        client_id: nextClientId
      }
    });

    res.json(payload);
  } catch (buildError) {
    console.error('Client switch failed:', buildError);
    res.status(500).json({ error: getAuthRouteErrorMessage(buildError, 'Could not switch workspace.') });
  }
});

router.post('/logout', requireAuth, async (req, res) => {
  try {
    await deleteSessionByToken(req.auth.token);
    res.json({ success: true });
  } catch (error) {
    console.error('Logout failed:', error);
    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not log out right now.') });
  }
});

router.get('/sessions', requireAuth, async (req, res) => {
  try {
    const sessions = await listSessionsForUser(req.auth.user.id);
    res.json({
      sessions: sessions.map((s) => ({
        ...s,
        isCurrent: s.id === req.auth.sessionId
      }))
    });
  } catch (error) {
    console.error('Session list failed:', error);
    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not load sessions.') });
  }
});

router.delete('/sessions/:id', requireAuth, async (req, res) => {
  const sessionId = String(req.params.id || '').trim();
  if (!sessionId) {
    return res.status(422).json({ error: 'Session id is required.' });
  }

  try {
    const removed = await deleteSessionById(req.auth.user.id, sessionId);
    if (!removed) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    res.json({ success: true });
  } catch (error) {
    console.error('Session revoke failed:', error);
    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not revoke session.') });
  }
});

router.post('/sessions/revoke-all', requireAuth, async (req, res) => {
  try {
    const revoked = await deleteOtherSessions(req.auth.user.id, req.auth.sessionId);
    res.json({ success: true, revoked });
  } catch (error) {
    console.error('Bulk session revoke failed:', error);
    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not revoke other sessions.') });
  }
});

router.post('/password-reset/request', passwordResetRequestRateLimit, async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  if (!email) {
    return res.status(422).json({ error: 'Email is required.' });
  }

  const genericResponse = { success: true };

  try {
    const user = await getUserByEmail(email);
    if (!user) {
      return res.json(genericResponse);
    }

    const { token } = await createPasswordReset(user.id);

    try {
      const result = await sendPasswordResetEmail({
        to: user.email,
        token,
        userName: user.full_name
      });
      if (!result.sent && process.env.NODE_ENV !== 'production') {
        return res.json({ ...genericResponse, devResetUrl: result.devResetUrl });
      }
    } catch (sendError) {
      console.error('Password reset email send failed:', sendError);
    }

    res.json(genericResponse);
  } catch (error) {
    console.error('Password reset request failed:', error);
    res.json(genericResponse);
  }
});

router.post('/password-reset/confirm', passwordResetConfirmRateLimit, async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const password = String(req.body?.password || '');

  if (!token) {
    return res.status(422).json({ error: 'Reset token is required.' });
  }

  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(422).json({ error: passwordError });
  }

  try {
    const resetRow = await consumePasswordReset(token);
    if (!resetRow) {
      return res.status(400).json({ error: 'This reset link is invalid or has expired. Please request a new one.' });
    }

    await updateUserPassword(resetRow.user_id, password);
    await deleteUserSessions(resetRow.user_id);

    res.json({ success: true });
  } catch (error) {
    console.error('Password reset confirm failed:', error);
    res.status(500).json({ error: getAuthRouteErrorMessage(error, 'Could not reset password right now.') });
  }
});

module.exports = router;
