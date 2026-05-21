const supabase = require('./supabase');

const WHATSAPP_TRACKING_FIELDS = [
  'whatsapp_message_id',
  'whatsapp_status',
  'whatsapp_error',
  'whatsapp_raw_payload'
];

function isWhatsAppTrackingSchemaError(errorOrMessage) {
  const rawMessage = String(errorOrMessage?.message || errorOrMessage || '').trim();
  if (!rawMessage) return false;

  return /((column|relation).*(whatsapp_message_id|whatsapp_status|whatsapp_error|whatsapp_raw_payload).*(does not exist|not found)|could not find.*(whatsapp_message_id|whatsapp_status|whatsapp_error|whatsapp_raw_payload).*(schema cache)?)/i.test(rawMessage);
}

function omitWhatsAppTrackingFields(payload = {}) {
  const next = { ...payload };
  for (const field of WHATSAPP_TRACKING_FIELDS) {
    delete next[field];
  }
  return next;
}

async function insertMessageWithTrackingFallback(payload) {
  const primary = await supabase
    .from('messages')
    .insert([payload])
    .select()
    .single();

  if (!primary.error || !isWhatsAppTrackingSchemaError(primary.error)) {
    return {
      ...primary,
      trackingEnabled: !primary.error,
      schemaMissing: false
    };
  }

  const fallback = await supabase
    .from('messages')
    .insert([omitWhatsAppTrackingFields(payload)])
    .select()
    .single();

  return {
    ...fallback,
    trackingEnabled: false,
    schemaMissing: true
  };
}

async function updateMessageByIdWithTrackingFallback(messageId, updates) {
  const primary = await supabase
    .from('messages')
    .update(updates)
    .eq('id', messageId)
    .select()
    .single();

  if (!primary.error || !isWhatsAppTrackingSchemaError(primary.error)) {
    return {
      ...primary,
      trackingEnabled: !primary.error,
      schemaMissing: false,
      skipped: false
    };
  }

  const fallbackUpdates = omitWhatsAppTrackingFields(updates);
  if (!Object.keys(fallbackUpdates).length) {
    return {
      data: null,
      error: null,
      trackingEnabled: false,
      schemaMissing: true,
      skipped: true
    };
  }

  const fallback = await supabase
    .from('messages')
    .update(fallbackUpdates)
    .eq('id', messageId)
    .select()
    .single();

  return {
    ...fallback,
    trackingEnabled: false,
    schemaMissing: true,
    skipped: false
  };
}

async function findMessageByWhatsAppIdWithFallback(whatsappMessageId) {
  if (!whatsappMessageId) {
    return {
      data: null,
      error: null,
      trackingEnabled: true,
      schemaMissing: false
    };
  }

  const primary = await supabase
    .from('messages')
    .select('*')
    .eq('whatsapp_message_id', whatsappMessageId)
    .maybeSingle();

  if (!primary.error || !isWhatsAppTrackingSchemaError(primary.error)) {
    return {
      ...primary,
      trackingEnabled: !primary.error,
      schemaMissing: false
    };
  }

  return {
    data: null,
    error: null,
    trackingEnabled: false,
    schemaMissing: true
  };
}

async function updateMessageByWhatsAppIdWithTrackingFallback(whatsappMessageId, updates) {
  const primary = await supabase
    .from('messages')
    .update(updates)
    .eq('whatsapp_message_id', whatsappMessageId);

  if (!primary.error || !isWhatsAppTrackingSchemaError(primary.error)) {
    return {
      ...primary,
      trackingEnabled: !primary.error,
      schemaMissing: false,
      skipped: false
    };
  }

  return {
    data: null,
    error: null,
    trackingEnabled: false,
    schemaMissing: true,
    skipped: true
  };
}

module.exports = {
  findMessageByWhatsAppIdWithFallback,
  insertMessageWithTrackingFallback,
  isWhatsAppTrackingSchemaError,
  updateMessageByIdWithTrackingFallback,
  updateMessageByWhatsAppIdWithTrackingFallback
};
