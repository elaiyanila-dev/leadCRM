const crypto = require('crypto');
const router = require('express').Router();
const {
  createLeadFromWhatsAppInbound,
  findLeadByPhoneForClient,
  resolveWhatsAppClient
} = require('../lib/lead-workflow');
const {
  findMessageByWhatsAppIdWithFallback,
  insertMessageWithTrackingFallback,
  updateMessageByWhatsAppIdWithTrackingFallback
} = require('../lib/message-tracking');
const {
  markWhatsAppMessageRead,
  normalizePhoneNumber
} = require('../lib/whatsapp');

function cleanText(value) {
  return String(value || '').trim();
}

function getWebhookVerifyToken() {
  return cleanText(
    process.env.WA_WEBHOOK_VERIFY_TOKEN
    || process.env.WHATSAPP_VERIFY_TOKEN
    || process.env.META_VERIFY_TOKEN
  );
}

function getWebhookAppSecret() {
  return cleanText(
    process.env.WA_APP_SECRET
    || process.env.WHATSAPP_APP_SECRET
    || process.env.META_APP_SECRET
  );
}

function getStatusErrorMessage(status = {}) {
  if (Array.isArray(status.errors) && status.errors.length) {
    return status.errors
      .map((error) => cleanText(error?.title || error?.message || error?.code))
      .filter(Boolean)
      .join('; ');
  }

  return null;
}

function isValidWebhookSignature(req) {
  const appSecret = getWebhookAppSecret();
  if (!appSecret) return true;

  const signature = cleanText(req.headers['x-hub-signature-256']);
  if (!signature.startsWith('sha256=')) return false;

  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(req.rawBody || '', 'utf8')
    .digest('hex');

  const actual = signature.slice('sha256='.length);
  if (actual.length !== expected.length) return false;

  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}

function extractInboundMessageBody(message = {}) {
  switch (message.type) {
    case 'text':
      return cleanText(message.text?.body);
    case 'button':
      return cleanText(message.button?.text || message.button?.payload);
    case 'interactive':
      return cleanText(
        message.interactive?.button_reply?.title
        || message.interactive?.list_reply?.title
        || message.interactive?.nfm_reply?.body
      );
    case 'image':
      return cleanText(message.image?.caption) || '[Image]';
    case 'document':
      return cleanText(message.document?.filename) || '[Document]';
    case 'audio':
      return '[Audio]';
    case 'video':
      return cleanText(message.video?.caption) || '[Video]';
    case 'sticker':
      return '[Sticker]';
    case 'location':
      return '[Location]';
    default:
      return `[${cleanText(message.type) || 'message'}]`;
  }
}

async function getMessageByWhatsAppId(whatsappMessageId) {
  const { data, error } = await findMessageByWhatsAppIdWithFallback(whatsappMessageId);
  if (error) {
    throw new Error(`WhatsApp message lookup failed: ${error.message}`);
  }

  return data;
}

async function saveInboundMessage({ client, lead, message, contactName }) {
  const existing = await getMessageByWhatsAppId(message.id);
  if (existing) return existing;

  const { data, error } = await insertMessageWithTrackingFallback({
      lead_id: lead.id,
      client_id: client.id,
      direction: 'in',
      body: extractInboundMessageBody(message),
      agent_name: cleanText(contactName) || 'Lead',
      auto_sent: false,
      whatsapp_message_id: cleanText(message.id) || null,
      whatsapp_status: 'received',
      whatsapp_error: null,
      whatsapp_raw_payload: message
    });

  if (error || !data) {
    throw new Error(error?.message || 'Could not save inbound WhatsApp message.');
  }

  return data;
}

async function resolveLeadForInboundMessage({ client, from, contactName }) {
  const existingLead = await findLeadByPhoneForClient({
    clientId: client.id,
    phone: from
  });

  if (existingLead) return existingLead;

  return createLeadFromWhatsAppInbound({
    client,
    phone: from,
    name: contactName
  });
}

async function processInboundMessages(value = {}) {
  const client = await resolveWhatsAppClient({
    phoneNumberId: value.metadata?.phone_number_id,
    displayPhoneNumber: value.metadata?.display_phone_number
  });

  if (!client?.id) {
    console.log(
      `No CRM client mapping found for WhatsApp phone ID ${value.metadata?.phone_number_id || 'unknown'}`
    );
    return;
  }

  const contactsByNumber = new Map(
    (value.contacts || [])
      .map((contact) => [
        normalizePhoneNumber(contact?.wa_id),
        cleanText(contact?.profile?.name) || 'Lead'
      ])
      .filter(([phone]) => phone)
  );

  for (const message of value.messages || []) {
    const from = normalizePhoneNumber(message.from);
    if (!from) continue;

    const contactName = contactsByNumber.get(from) || 'Lead';
    const lead = await resolveLeadForInboundMessage({
      client,
      from,
      contactName
    });

    await saveInboundMessage({
      client,
      lead,
      message,
      contactName
    });

    markWhatsAppMessageRead({
      messageId: message.id,
      client
    }).catch((error) => {
      console.error(`Could not mark WhatsApp message ${message.id} as read:`, error.message);
    });
  }
}

async function processStatusUpdates(value = {}) {
  for (const status of value.statuses || []) {
    const whatsappMessageId = cleanText(status.id || status.message_id);
    if (!whatsappMessageId) continue;

    const updates = {
      whatsapp_status: cleanText(status.status) || 'updated',
      whatsapp_raw_payload: status
    };

    const errorMessage = getStatusErrorMessage(status);
    if (errorMessage) {
      updates.whatsapp_error = errorMessage;
    }

    const { error } = await updateMessageByWhatsAppIdWithTrackingFallback(whatsappMessageId, updates);

    if (error) {
      console.error(`WhatsApp status update failed for ${whatsappMessageId}:`, error.message);
    }
  }
}

router.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const verifyToken = getWebhookVerifyToken();

  if (mode === 'subscribe' && verifyToken && token === verifyToken) {
    return res.status(200).send(challenge);
  }

  res.sendStatus(403);
});

router.post('/', async (req, res) => {
  if (!isValidWebhookSignature(req)) {
    return res.status(403).json({ error: 'Invalid WhatsApp webhook signature.' });
  }

  res.sendStatus(200);

  try {
    if (req.body?.object !== 'whatsapp_business_account') return;

    for (const entry of req.body.entry || []) {
      for (const change of entry.changes || []) {
        if (change?.field !== 'messages') continue;

        const value = change.value || {};
        if (Array.isArray(value.messages) && value.messages.length) {
          await processInboundMessages(value);
        }

        if (Array.isArray(value.statuses) && value.statuses.length) {
          await processStatusUpdates(value);
        }
      }
    }
  } catch (error) {
    console.error('WhatsApp webhook error:', error.message);
  }
});

module.exports = router;
