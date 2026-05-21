const axios = require('axios');

function firstFilled(values) {
  return values.find((value) => value !== undefined && value !== null && String(value).trim() !== '');
}

function cleanText(value) {
  return String(value || '').trim();
}

function normalizePhoneNumber(phone) {
  const raw = cleanText(phone);
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';

  const defaultCountryCode = String(process.env.WA_DEFAULT_COUNTRY_CODE || '91').replace(/\D/g, '');

  if (raw.startsWith('+')) return digits;
  if (digits.length > 10) return digits;
  if (!defaultCountryCode || digits.startsWith(defaultCountryCode)) return digits;

  return `${defaultCountryCode}${digits}`;
}

function getBusinessWhatsAppNumber(client = {}) {
  const number = firstFilled([
    client.wa_business_number,
    client.whatsapp_number,
    client.wa_phone_number,
    client.business_phone,
    client.phone,
    process.env.WA_BUSINESS_PHONE,
    process.env.WA_PHONE_NUMBER
  ]);

  return number ? String(number).replace(/\D/g, '') : '';
}

function getClientWhatsAppAccessToken(client = {}) {
  return cleanText(client.wa_token);
}

function getDefaultWhatsAppAccessToken() {
  return cleanText(process.env.WA_ACCESS_TOKEN);
}

function getWhatsAppAccessToken(client = {}) {
  return cleanText(firstFilled([getClientWhatsAppAccessToken(client), getDefaultWhatsAppAccessToken()]));
}

function getClientWhatsAppPhoneId(client = {}) {
  return cleanText(client.wa_phone_id);
}

function getDefaultWhatsAppPhoneId() {
  return cleanText(process.env.WA_PHONE_NUMBER_ID);
}

function getWhatsAppPhoneId(client = {}) {
  return cleanText(firstFilled([getClientWhatsAppPhoneId(client), getDefaultWhatsAppPhoneId()]));
}

function getWhatsAppGraphVersion() {
  return cleanText(process.env.WA_GRAPH_VERSION || process.env.META_GRAPH_VERSION) || 'v25.0';
}

function getWhatsAppApiConfig(client = {}) {
  return {
    token: getWhatsAppAccessToken(client),
    phoneId: getWhatsAppPhoneId(client),
    graphVersion: getWhatsAppGraphVersion()
  };
}

function isWhatsAppAuthError(error) {
  const apiError = error?.response?.data?.error;
  const apiMessage = cleanText(apiError?.message);
  const apiCode = cleanText(apiError?.code);
  const apiSubcode = cleanText(apiError?.error_subcode);

  return (
    apiCode === '190'
    || apiSubcode === '463'
    || /access token|session has expired/i.test(apiMessage)
  );
}

function isWhatsAppPhoneIdError(error) {
  const apiError = error?.response?.data?.error;
  const apiMessage = cleanText(apiError?.message);
  const apiCode = cleanText(apiError?.code);
  const apiSubcode = cleanText(apiError?.error_subcode);

  return (
    apiCode === '100'
    && (
      apiSubcode === '33'
      || /unsupported post request|object with id .* does not exist|does not support this operation|permission missing/i.test(apiMessage)
    )
  );
}

function getWhatsAppErrorMessage(error) {
  const apiError = error?.response?.data?.error;
  const apiMessage = cleanText(apiError?.message);
  const apiType = cleanText(apiError?.type);
  const apiCode = cleanText(apiError?.code);
  const apiSubcode = cleanText(apiError?.error_subcode);

  if (apiMessage) {
    const diagnosticBits = [apiType, apiCode ? `code ${apiCode}` : '', apiSubcode ? `subcode ${apiSubcode}` : '']
      .filter(Boolean)
      .join(', ');

    if (isWhatsAppAuthError(error)) {
      if (error?.whatsappUsedClientOverride) {
        return 'WhatsApp authentication failed. This workspace has a saved WhatsApp token override that takes priority over WA_ACCESS_TOKEN. Clear or replace the override in Integrations, or update the server token. Temporary Meta tokens often expire quickly.';
      }

      return 'WhatsApp authentication failed. Check the workspace token override in Integrations, or WA_ACCESS_TOKEN and WA_PHONE_NUMBER_ID on the server. Temporary Meta tokens often expire quickly.';
    }

    if (isWhatsAppPhoneIdError(error)) {
      if (error?.whatsappUsedPhoneIdOverride) {
        return 'WhatsApp send failed because this workspace has a saved Phone Number ID override that Meta rejected. Replace or clear the override in Integrations so the server WA_PHONE_NUMBER_ID can be used again. Use the Meta WhatsApp Phone Number ID, not the public WhatsApp number, Page ID, form ID, or WhatsApp Business Account ID.';
      }

      return 'WhatsApp send failed because Meta rejected the configured Phone Number ID for this token. Check the workspace overrides in Integrations, or WA_PHONE_NUMBER_ID and WA_ACCESS_TOKEN on the server. Use the Meta WhatsApp Phone Number ID, not the public WhatsApp number, Page ID, form ID, or WhatsApp Business Account ID.';
    }

    return diagnosticBits ? `${apiMessage} (${diagnosticBits})` : apiMessage;
  }

  return cleanText(error?.message) || 'Unknown WhatsApp error';
}

async function postWhatsAppApiRequest({ token, phoneId, graphVersion, payload }) {
  const { data } = await axios.post(
    `https://graph.facebook.com/${graphVersion}/${phoneId}/messages`,
    payload,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    }
  );

  return data || {};
}

async function sendWhatsAppApiRequest({ client = {}, payload }) {
  const clientPhoneId = getClientWhatsAppPhoneId(client);
  const defaultPhoneId = getDefaultWhatsAppPhoneId();
  const phoneId = cleanText(firstFilled([clientPhoneId, defaultPhoneId]));
  const graphVersion = getWhatsAppGraphVersion();
  const clientToken = getClientWhatsAppAccessToken(client);
  const defaultToken = getDefaultWhatsAppAccessToken();
  const token = cleanText(firstFilled([clientToken, defaultToken]));

  if (!token || !phoneId) {
    throw new Error('WhatsApp access token or phone number ID is missing.');
  }

  try {
    return await postWhatsAppApiRequest({ token, phoneId, graphVersion, payload });
  } catch (error) {
    if (clientToken && defaultToken && clientToken !== defaultToken && isWhatsAppAuthError(error)) {
      console.warn('WhatsApp workspace token override was rejected. Retrying with the server default token.');

      try {
        return await postWhatsAppApiRequest({
          token: defaultToken,
          phoneId,
          graphVersion,
          payload
        });
      } catch (fallbackError) {
        fallbackError.whatsappUsedClientOverride = true;
        fallbackError.whatsappRetriedServerDefault = true;
        throw fallbackError;
      }
    }

    if (clientToken && isWhatsAppAuthError(error)) {
      error.whatsappUsedClientOverride = true;
    }

    if (clientPhoneId && isWhatsAppPhoneIdError(error)) {
      error.whatsappUsedPhoneIdOverride = true;
    }

    throw error;
  }
}

function getTemplateParameterValue(key, lead = {}, client = {}) {
  switch (key) {
    case 'name':
      return lead.name || 'there';
    case 'phone':
      return normalizePhoneNumber(lead.phone) || 'not provided';
    case 'email':
      return lead.email || 'not provided';
    case 'campaign':
      return lead.campaign || 'your enquiry';
    case 'source':
      return lead.source || 'website';
    case 'business_name':
      return client.business_name || client.name || 'our team';
    default:
      return lead[key] || client[key] || '';
  }
}

function getTemplateParameters(lead = {}, client = {}, templateName) {
  if (templateName === 'hello_world') return [];

  const rawKeys = firstFilled([
    client.wa_template_params,
    process.env.WA_TEMPLATE_PARAMS
  ]);

  const keys = rawKeys
    ? String(rawKeys).split(',').map((key) => key.trim()).filter(Boolean)
    : [];

  return keys
    .map((key) => getTemplateParameterValue(key, lead, client))
    .filter(Boolean)
    .map((text) => ({ type: 'text', text: String(text).slice(0, 1024) }));
}

async function sendWhatsAppTemplate(lead = {}, client = {}) {
  const to = normalizePhoneNumber(lead.phone);

  if (!to) {
    console.log('WhatsApp not configured for this lead — skipping send');
    return false;
  }

  const templateName = firstFilled([
    client.wa_template_name,
    process.env.WA_TEMPLATE_NAME,
    'hello_world'
  ]);
  const languageCode = firstFilled([
    client.wa_template_lang,
    process.env.WA_TEMPLATE_LANG,
    process.env.WA_TEMPLATE_LANGUAGE,
    'en_US'
  ]);

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: templateName,
      language: { code: languageCode }
    }
  };

  const parameters = getTemplateParameters(lead, client, templateName);
  if (parameters.length) {
    payload.template.components = [{
      type: 'body',
      parameters
    }];
  }

  try {
    const data = await sendWhatsAppApiRequest({ client, payload });
    const messageId = data?.messages?.[0]?.id || null;
    console.log(`WhatsApp template sent to ${lead.name || 'lead'} (${to})`);
    return {
      ok: true,
      messageId,
      status: 'sent'
    };
  } catch (err) {
    const metaError = err.response?.data?.error;
    const code = metaError?.code ?? null;
    const subcode = metaError?.error_subcode ?? null;
    const detail = metaError?.error_data?.details || metaError?.message || err.message || 'WhatsApp send failed.';
    console.error('WhatsApp error:', err.response?.data || err.message);
    return {
      ok: false,
      code,
      subcode,
      error: detail
    };
  }
}

async function sendWhatsAppText({ to, text, client = {}, replyMessageId = null }) {
  const normalizedTo = normalizePhoneNumber(to);
  const body = cleanText(text);

  if (!normalizedTo || !body) {
    throw new Error('Recipient phone number and message text are required.');
  }

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizedTo,
    type: 'text',
    text: {
      body,
      preview_url: false
    }
  };

  if (replyMessageId) {
    payload.context = { message_id: cleanText(replyMessageId) };
  }

  const data = await sendWhatsAppApiRequest({ client, payload });
  return {
    messageId: data?.messages?.[0]?.id || null,
    status: 'sent'
  };
}

async function markWhatsAppMessageRead({ messageId, client = {} }) {
  const nextMessageId = cleanText(messageId);
  if (!nextMessageId) return false;

  try {
    await sendWhatsAppApiRequest({
      client,
      payload: {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: nextMessageId
      }
    });
    return true;
  } catch (error) {
    console.error('WhatsApp mark-read error:', error.response?.data || error.message);
    return false;
  }
}

function buildLeadWhatsAppText(lead = {}, client = {}) {
  const businessName = firstFilled([client.business_name, client.name, 'your team']);
  const interestLine = lead.campaign
    ? ` I am interested in ${lead.campaign}.`
    : '';

  return `Hi ${businessName}, I'm ${lead.name || 'a customer'}.${interestLine} Please share more details with me.`;
}

function buildLeadWhatsAppUrl(lead = {}, client = {}) {
  const businessNumber = getBusinessWhatsAppNumber(client);
  if (!businessNumber) return null;

  return `https://wa.me/${businessNumber}?text=${encodeURIComponent(buildLeadWhatsAppText(lead, client))}`;
}

function buildAutoReplyMessage(lead = {}, client = {}) {
  const businessName = firstFilled([client.business_name, client.name, 'Our team']);

  if (lead.campaign) {
    return `Hi ${lead.name || 'there'}! Thanks for your interest in ${lead.campaign}. ${businessName} will reach out to you shortly on WhatsApp.`;
  }

  return `Hi ${lead.name || 'there'}! Thanks for your enquiry. ${businessName} will reach out to you shortly on WhatsApp.`;
}

module.exports = {
  buildAutoReplyMessage,
  buildLeadWhatsAppText,
  buildLeadWhatsAppUrl,
  getBusinessWhatsAppNumber,
  getWhatsAppApiConfig,
  getWhatsAppErrorMessage,
  normalizePhoneNumber,
  markWhatsAppMessageRead,
  sendWhatsAppText,
  sendWhatsAppTemplate
};
