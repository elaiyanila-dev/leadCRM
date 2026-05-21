const router = require('express').Router();
const supabase = require('../lib/supabase');
const axios = require('axios');
const { getLeadByIdForClient, requireAuth } = require('../lib/auth');
const { getClientById } = require('../lib/lead-workflow');
const {
  insertMessageWithTrackingFallback,
  isWhatsAppTrackingSchemaError,
  updateMessageByIdWithTrackingFallback
} = require('../lib/message-tracking');
const { getWhatsAppErrorMessage, sendWhatsAppText, sendWhatsAppTemplate } = require('../lib/whatsapp');

function getMessagesRouteErrorMessage(error, fallbackMessage) {
  const rawMessage = String(error?.message || '').trim();
  if (!rawMessage) return fallbackMessage;

  if (isWhatsAppTrackingSchemaError(rawMessage)) {
    return 'WhatsApp inbox setup is incomplete. Run backend/sql/setup-whatsapp-inbox.sql in the Supabase SQL Editor, then try again.';
  }

  return fallbackMessage;
}

function getSendFailureStatusCode(errorMessage) {
  if (/24.?hour|customer service window|free.?form|outside.*window/i.test(String(errorMessage || ''))) {
    return 422;
  }

  return 502;
}

function serializeWhatsAppErrorPayload(error) {
  return error?.response?.data || { message: error?.message || 'Unknown WhatsApp error' };
}

// GET messages for a lead
router.get('/', requireAuth, async (req, res) => {
  const { lead_id } = req.query;
  if (!lead_id) return res.status(400).json({ error: 'lead_id required' });

  const lead = await getLeadByIdForClient(lead_id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Lead not found' });

  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('lead_id', lead_id)
    .eq('client_id', req.auth.clientId)
    .order('created_at', { ascending: true });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET inbox — all open conversations for a client
router.get('/inbox', requireAuth, async (req, res) => {
  // Get latest message per lead
  const { data, error } = await supabase
    .from('messages')
    .select('*, leads(id, name, phone, stage, score)')
    .eq('client_id', req.auth.clientId)
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  // Group by lead_id, keep only latest message per lead
  const seen = new Set();
  const inbox = [];
  for (const msg of data) {
    if (!seen.has(msg.lead_id)) {
      seen.add(msg.lead_id);
      inbox.push(msg);
    }
  }
  res.json(inbox);
});

// POST send message (agent reply)
router.post('/send', requireAuth, async (req, res) => {
  const { lead_id, body, agent_name } = req.body;
  if (!lead_id || !body) return res.status(422).json({ error: 'lead_id and body required' });

  const lead = await getLeadByIdForClient(lead_id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Lead not found' });

  const client = await getClientById(lead.client_id);
  if (!client?.id) {
    return res.status(404).json({ error: 'Client not found for this lead.' });
  }

  const {
    data: msg,
    error,
    trackingEnabled
  } = await insertMessageWithTrackingFallback({
      lead_id,
      client_id: lead.client_id,
      direction: 'out',
      body,
      agent_name: agent_name || 'Agent',
      auto_sent: false,
      whatsapp_status: 'pending'
    });

  if (error || !msg) {
    return res.status(500).json({
      error: getMessagesRouteErrorMessage(error, 'Could not create message record.')
    });
  }

  try {
    const sent = await sendWhatsAppText({
      to: lead.phone,
      text: body,
      client
    });

    const {
      data: updatedMessage,
      error: updateError,
      skipped: skippedTrackingUpdate
    } = await updateMessageByIdWithTrackingFallback(msg.id, {
        whatsapp_message_id: sent.messageId || null,
        whatsapp_status: sent.status || 'sent',
        whatsapp_error: null,
        whatsapp_raw_payload: sent
      });

    if (updateError || (!updatedMessage && !skippedTrackingUpdate)) {
      return res.status(500).json({
        error: getMessagesRouteErrorMessage(updateError, 'WhatsApp sent, but the CRM message could not be updated.')
      });
    }

    res.json(updatedMessage || {
      ...msg,
      whatsapp_message_id: sent.messageId || null,
      whatsapp_status: sent.status || 'sent',
      whatsapp_error: null,
      whatsapp_raw_payload: sent,
      tracking_enabled: trackingEnabled
    });
  } catch (sendError) {
    const errorMessage = getWhatsAppErrorMessage(sendError);

    await updateMessageByIdWithTrackingFallback(msg.id, {
        whatsapp_status: 'failed',
        whatsapp_error: errorMessage,
        whatsapp_raw_payload: serializeWhatsAppErrorPayload(sendError)
      });

    res.status(getSendFailureStatusCode(errorMessage)).json({ error: errorMessage });
  }
});

// POST send template (fallback when 24h customer service window is closed)
router.post('/send-template', requireAuth, async (req, res) => {
  const { lead_id } = req.body;
  if (!lead_id) return res.status(422).json({ error: 'lead_id required' });

  const lead = await getLeadByIdForClient(lead_id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Lead not found' });

  const client = await getClientById(lead.client_id);
  if (!client?.id) return res.status(404).json({ error: 'Client not found for this lead.' });

  const templateLabel = client.wa_template_name || process.env.WA_TEMPLATE_NAME || 'hello_world';
  const { data: msg, error } = await insertMessageWithTrackingFallback({
    lead_id,
    client_id: lead.client_id,
    direction: 'out',
    body: `[template:${templateLabel}]`,
    agent_name: req.body.agent_name || 'Agent',
    auto_sent: false,
    whatsapp_status: 'pending'
  });

  if (error || !msg) {
    return res.status(500).json({
      error: getMessagesRouteErrorMessage(error, 'Could not create message record.')
    });
  }

  try {
    const sent = await sendWhatsAppTemplate(lead, client);
    if (!sent) throw new Error('Template send returned no result');
    if (!sent.ok) {
      const codePart = sent.code != null ? `Meta ${sent.code}${sent.subcode ? '.' + sent.subcode : ''}: ` : '';
      throw new Error(`${codePart}${sent.error || 'Template send failed.'}`);
    }
    const { data: updatedMessage } = await updateMessageByIdWithTrackingFallback(msg.id, {
      whatsapp_message_id: sent.messageId || null,
      whatsapp_status: sent.status || 'sent',
      whatsapp_error: null,
      whatsapp_raw_payload: sent
    });
    res.json(updatedMessage || msg);
  } catch (sendError) {
    const errorMessage = getWhatsAppErrorMessage(sendError);
    await updateMessageByIdWithTrackingFallback(msg.id, {
      whatsapp_status: 'failed',
      whatsapp_error: errorMessage,
      whatsapp_raw_payload: serializeWhatsAppErrorPayload(sendError)
    });
    res.status(getSendFailureStatusCode(errorMessage)).json({ error: errorMessage });
  }
});

// POST auto-send (triggered by webhook on new lead)
router.post('/auto-send', async (req, res) => {
  const { lead_id, client_id, body } = req.body;

  const { data: msg, error } = await insertMessageWithTrackingFallback({
      lead_id,
      client_id,
      direction: 'out',
      body,
      agent_name: 'System',
      auto_sent: true,
      whatsapp_status: 'pending'
    });

  if (error) {
    return res.status(500).json({
      error: getMessagesRouteErrorMessage(error, 'Could not create auto message record.')
    });
  }
  res.json(msg);
});

// GET AI reply suggestion
router.get('/suggest', requireAuth, async (req, res) => {
  const { lead_id } = req.query;
  if (!lead_id) return res.status(400).json({ error: 'lead_id required' });

  const lead = await getLeadByIdForClient(lead_id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Lead not found' });

  // Get last 5 messages
  const { data: messages } = await supabase
    .from('messages')
    .select('direction, body')
    .eq('lead_id', lead_id)
    .eq('client_id', req.auth.clientId)
    .order('created_at', { ascending: false })
    .limit(5);

  const conversation = (messages || [])
    .reverse()
    .map(m => `${m.direction === 'in' ? 'Lead' : 'Agent'}: ${m.body}`)
    .join('\n');

  try {
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model: 'claude-sonnet-4-20250514',
        max_tokens: 150,
        system: `You are a helpful sales assistant for a business. Suggest the next best reply to send to this lead via WhatsApp. Keep it under 2 sentences, friendly, conversational. Lead name: ${lead?.name}. Lead stage: ${lead?.stage}. Score: ${lead?.score}. Reply with just the message text, nothing else.`,
        messages: [{ role: 'user', content: `Conversation so far:\n${conversation}\n\nSuggest the next reply:` }]
      },
      {
        headers: {
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json'
        }
      }
    );
    const suggestion = response.data.content[0].text;
    res.json({ suggestion });
  } catch (err) {
    res.json({ suggestion: "Hi! Just checking in — would you like to know more details? Happy to help!" });
  }
});

module.exports = router;
