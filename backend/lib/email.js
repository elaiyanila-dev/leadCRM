const { Resend } = require('resend');

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const EMAIL_FROM = process.env.EMAIL_FROM || 'Leadcrm <onboarding@resend.dev>';
const APP_URL = (process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, '');

let client = null;

function getClient() {
  if (!RESEND_API_KEY) return null;
  if (!client) client = new Resend(RESEND_API_KEY);
  return client;
}

function buildResetUrl(token) {
  return `${APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
}

async function sendPasswordResetEmail({ to, token, userName }) {
  const resend = getClient();
  const resetUrl = buildResetUrl(token);

  if (!resend) {
    console.warn('[email] RESEND_API_KEY not set — skipping send. Reset URL was:', resetUrl);
    return { sent: false, devResetUrl: resetUrl };
  }

  const displayName = (userName || '').trim() || 'there';
  const subject = 'Reset your Leadcrm password';
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#111">
      <h2 style="margin-bottom:8px">Reset your password</h2>
      <p>Hi ${displayName},</p>
      <p>We received a request to reset your Leadcrm password. Click the button below to choose a new one. This link is valid for 30 minutes.</p>
      <p style="margin:24px 0">
        <a href="${resetUrl}"
           style="background:#2563eb;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">
          Reset password
        </a>
      </p>
      <p style="font-size:13px;color:#555">If the button doesn't work, paste this link into your browser:<br>
        <a href="${resetUrl}">${resetUrl}</a>
      </p>
      <p style="font-size:13px;color:#555">If you didn't request this, you can safely ignore this email.</p>
    </div>
  `;
  const text = `Reset your Leadcrm password\n\nHi ${displayName},\n\nOpen this link (valid 30 minutes) to choose a new password:\n${resetUrl}\n\nIf you didn't request this, ignore this email.`;

  const { data, error } = await resend.emails.send({
    from: EMAIL_FROM,
    to,
    subject,
    html,
    text
  });

  if (error) {
    throw new Error(`Email send failed: ${error.message || JSON.stringify(error)}`);
  }

  return { sent: true, id: data?.id || null };
}

module.exports = {
  sendPasswordResetEmail,
  buildResetUrl
};
