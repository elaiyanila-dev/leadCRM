const axios = require('axios');
const supabase = require('./supabase');
const { slugifyValue } = require('./auth');
const { findClientByFbIdentifier } = require('./fb-page-mapping');
const {
  insertMessageWithTrackingFallback,
  updateMessageByIdWithTrackingFallback
} = require('./message-tracking');
const {
  buildAutoReplyMessage,
  normalizePhoneNumber,
  sendWhatsAppTemplate
} = require('./whatsapp');

async function scoreLead(lead) {
  try {
    const response = await axios.post(
      'https://api.anthropic.com/v1/messages',
      {
        model: 'claude-sonnet-4-20250514',
        max_tokens: 150,
        system: 'Score this lead as hot, warm, or cold. Return ONLY valid JSON like this: {"score":"hot","reason":"one sentence explanation"}',
        messages: [{
          role: 'user',
          content: `Name: ${lead.name}, Phone: ${lead.phone}, Email: ${lead.email || 'none'}, Source: ${lead.source || 'manual'}, Campaign: ${lead.campaign || 'none'}`
        }]
      },
      {
        headers: {
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json'
        }
      }
    );

    const parsed = JSON.parse(response.data.content[0].text.trim());
    return {
      score: parsed.score || 'cold',
      reason: parsed.reason || ''
    };
  } catch (err) {
    console.error('Scoring error:', err.message);
    return {
      score: 'cold',
      reason: 'Could not score automatically'
    };
  }
}

async function getClientById(clientId) {
  if (!clientId) return null;

  const { data, error } = await supabase
    .from('clients')
    .select('*')
    .eq('id', clientId)
    .maybeSingle();

  if (error) {
    console.error(`Client lookup failed for ${clientId}:`, error.message);
    return null;
  }

  return data;
}

function isUuidLike(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || '').trim());
}

function getClientPublicRefs(client = {}) {
  return [
    client.id,
    client.slug,
    client.client_slug,
    client.public_slug,
    client.form_slug,
    client.code,
    client.short_code,
    client.business_name,
    client.name
  ].filter(Boolean);
}

async function getClientByIdentifier(identifier) {
  const rawIdentifier = String(identifier || '').trim();
  if (!rawIdentifier) return null;

  if (isUuidLike(rawIdentifier)) {
    const byId = await getClientById(rawIdentifier);
    if (byId) return byId;
  }

  const { data: bySlug, error: slugError } = await supabase
    .from('clients')
    .select('*')
    .eq('form_slug', slugifyValue(rawIdentifier))
    .maybeSingle();

  if (slugError) {
    console.error(`Client slug lookup failed for ${rawIdentifier}:`, slugError.message);
    return null;
  }

  if (bySlug) return bySlug;

  const { data: clients, error } = await supabase
    .from('clients')
    .select('*')
    .limit(200);

  if (error) {
    console.error(`Client public lookup failed for ${rawIdentifier}:`, error.message);
    return null;
  }

  const normalized = rawIdentifier.toLowerCase();
  const slugified = slugifyValue(rawIdentifier);

  return (clients || []).find((client) => (
    getClientPublicRefs(client).some((candidate) => {
      const candidateText = String(candidate).trim();
      return candidateText.toLowerCase() === normalized || slugifyValue(candidateText) === slugified;
    })
  )) || null;
}

function matchesAny(value, candidates = []) {
  if (!value) return false;
  return candidates.some((candidate) => candidate && String(candidate) === String(value));
}

async function resolveMetaClient({ pageId, formId }) {
  const fromMapping = await findClientByFbIdentifier({ pageId, formId });
  if (fromMapping?.client) return fromMapping.client;

  if (pageId) {
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('meta_page_id', String(pageId))
      .maybeSingle();

    if (error) {
      console.error(`Legacy meta_page_id lookup failed for ${pageId}:`, error.message);
    } else if (data) {
      return data;
    }
  }

  if (formId) {
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('meta_form_id', String(formId))
      .maybeSingle();

    if (error) {
      console.error(`Legacy meta_form_id lookup failed for ${formId}:`, error.message);
    } else if (data) {
      return data;
    }
  }

  return null;
}

async function resolveWhatsAppClient({ phoneNumberId, displayPhoneNumber }) {
  const normalizedDisplayNumber = normalizePhoneNumber(displayPhoneNumber);
  const { data: clients, error } = await supabase
    .from('clients')
    .select('*')
    .limit(200);

  if (error) {
    console.error('WhatsApp client lookup failed:', error.message);
    return null;
  }

  if (!clients?.length) return null;

  return clients.find((client) => (
    matchesAny(phoneNumberId, [
      client.wa_phone_id,
      client.whatsapp_phone_id,
      client.phone_number_id
    ]) || matchesAny(normalizedDisplayNumber, [
      normalizePhoneNumber(client.wa_business_number),
      normalizePhoneNumber(client.whatsapp_number),
      normalizePhoneNumber(client.wa_phone_number),
      normalizePhoneNumber(client.business_phone),
      normalizePhoneNumber(client.phone)
    ])
  )) || null;
}

async function findLeadByPhoneForClient({ clientId, phone }) {
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!clientId || !normalizedPhone) return null;

  const { data: leads, error } = await supabase
    .from('leads')
    .select('*')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    console.error(`Lead phone lookup failed for client ${clientId}:`, error.message);
    return null;
  }

  return (leads || []).find((lead) => normalizePhoneNumber(lead.phone) === normalizedPhone) || null;
}

async function createLeadFromWhatsAppInbound({ client, phone, name }) {
  if (!client?.id) {
    throw new Error('Client is required to create an inbound WhatsApp lead.');
  }

  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone) {
    throw new Error('Inbound WhatsApp lead requires a valid phone number.');
  }

  const { data: lead, error } = await supabase
    .from('leads')
    .insert([{
      client_id: client.id,
      name: String(name || '').trim() || 'WhatsApp contact',
      phone: normalizedPhone,
      email: null,
      source: 'whatsapp-inbound',
      campaign: null,
      stage: 'contacted',
      score: 'cold',
      score_reason: 'Created from an inbound WhatsApp message.',
      auto_wa_sent: false
    }])
    .select()
    .single();

  if (error || !lead) {
    throw new Error(error?.message || 'Could not create inbound WhatsApp lead.');
  }

  return lead;
}

async function findExistingAutoReply(leadId) {
  if (!leadId) return null;

  const { data, error } = await supabase
    .from('messages')
    .select('id, whatsapp_status, whatsapp_message_id')
    .eq('lead_id', leadId)
    .eq('direction', 'out')
    .eq('auto_sent', true)
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(`Auto-reply idempotency check failed for lead ${leadId}:`, error.message);
    return null;
  }

  return data || null;
}

async function processNewLead(lead, client = {}) {
  const existingAutoReply = await findExistingAutoReply(lead.id);
  if (existingAutoReply) {
    console.log(`Auto-reply already attempted for lead ${lead.id} (status=${existingAutoReply.whatsapp_status}); skipping retry.`);
    return { skipped: true, reason: 'auto-reply-already-attempted', existingMessageId: existingAutoReply.id };
  }

  const { score, reason } = await scoreLead(lead);
  const autoMessage = buildAutoReplyMessage(lead, client);

  const { data: messageRow, error: messageInsertError } = await insertMessageWithTrackingFallback({
      lead_id: lead.id,
      client_id: lead.client_id,
      direction: 'out',
      body: autoMessage,
      agent_name: 'System',
      auto_sent: true,
      whatsapp_status: 'pending'
    });

  if (messageInsertError) {
    console.error(`Lead message insert failed for ${lead.id}:`, messageInsertError.message);
  }

  const { error: updateError } = await supabase
    .from('leads')
    .update({ score, score_reason: reason })
    .eq('id', lead.id);

  if (updateError) {
    console.error(`Lead score update failed for ${lead.id}:`, updateError.message);
  }

  const sent = await sendWhatsAppTemplate(lead, client);
  const sendOk = !!(sent && sent.ok);

  if (messageRow?.id) {
    const messageUpdates = {
      whatsapp_status: sendOk ? 'sent' : 'failed'
    };

    if (sendOk && sent.messageId) {
      messageUpdates.whatsapp_message_id = sent.messageId;
    }

    if (!sendOk && sent && (sent.error || sent.code != null)) {
      const codePart = sent.code != null ? `Meta ${sent.code}${sent.subcode ? '.' + sent.subcode : ''}: ` : '';
      messageUpdates.whatsapp_error = `${codePart}${sent.error || 'Send failed.'}`.slice(0, 500);
    }

    const { error: messageUpdateError } = await updateMessageByIdWithTrackingFallback(messageRow.id, messageUpdates);

    if (messageUpdateError) {
      console.error(`Lead message status update failed for ${lead.id}:`, messageUpdateError.message);
    }
  }

  if (sendOk) {
    const { error: waUpdateError } = await supabase
      .from('leads')
      .update({ auto_wa_sent: true })
      .eq('id', lead.id);

    if (waUpdateError) {
      console.error(`Lead WhatsApp status update failed for ${lead.id}:`, waUpdateError.message);
    }

    try {
      const { enqueueLeadFollowUp } = require('./queues/lead-followups');
      await enqueueLeadFollowUp({ leadId: lead.id, clientId: lead.client_id, stage: 1 });
    } catch (followUpError) {
      console.error(`Follow-up scheduling failed for ${lead.id}:`, followUpError.message);
    }
  }

  return { score, reason, sent: sendOk ? sent : false, autoMessage };
}

module.exports = {
  createLeadFromWhatsAppInbound,
  findLeadByPhoneForClient,
  getClientById,
  getClientByIdentifier,
  processNewLead,
  resolveMetaClient,
  resolveWhatsAppClient,
  scoreLead
};
