const router = require('express').Router();
const supabase = require('../lib/supabase');
const { requireAuth } = require('../lib/auth');
const { removeClientFbPage, upsertClientFbPage } = require('../lib/fb-page-mapping');

function cleanText(value) {
  const text = String(value || '').trim();
  return text || null;
}

function hasMetaTokenConfigured() {
  return Boolean(String(process.env.META_ACCESS_TOKEN || process.env.META_GRAPH_ACCESS_TOKEN || '').trim());
}

function hasWhatsAppTokenConfigured() {
  return Boolean(String(process.env.WA_ACCESS_TOKEN || '').trim());
}

function hasWhatsAppPhoneIdConfigured() {
  return Boolean(String(process.env.WA_PHONE_NUMBER_ID || '').trim());
}

function isMissingMetaColumnsError(error) {
  const message = String(error?.message || '').trim();
  return /((column|relation).*(meta_page_id|meta_form_id|meta_access_token|meta_lead_id|wa_phone_id|wa_token|wa_template_name|wa_template_lang|wa_template_params|google_webhook_key).*(does not exist|not found)|could not find.*(meta_page_id|meta_form_id|meta_access_token|meta_lead_id|wa_phone_id|wa_token|wa_template_name|wa_template_lang|wa_template_params|google_webhook_key).*(schema cache)?)/i.test(message);
}

function isMetaPermissionsError(error) {
  const message = String(error?.message || '').trim();
  return /(permission denied|42501).*(clients|leads)/i.test(message);
}

function serializeIntegrationSettings(client = {}) {
  return {
    client: {
      id: client.id,
      name: cleanText(client.name) || 'Client',
      formSlug: cleanText(client.form_slug) || ''
    },
    metaPageId: cleanText(client.meta_page_id) || '',
    metaFormId: cleanText(client.meta_form_id) || '',
    hasMetaAccessToken: Boolean(cleanText(client.meta_access_token)),
    usesDefaultMetaAccessToken: hasMetaTokenConfigured(),
    whatsappBusinessNumber: cleanText(client.wa_business_number) || '',
    whatsappPhoneId: cleanText(client.wa_phone_id) || '',
    whatsappTemplateName: cleanText(client.wa_template_name) || '',
    whatsappTemplateLang: cleanText(client.wa_template_lang) || '',
    whatsappTemplateParams: cleanText(client.wa_template_params) || '',
    hasWhatsAppToken: Boolean(cleanText(client.wa_token)),
    usesDefaultWhatsAppToken: hasWhatsAppTokenConfigured(),
    usesDefaultWhatsAppPhoneId: hasWhatsAppPhoneIdConfigured(),
    hasGoogleWebhookKey: Boolean(cleanText(client.google_webhook_key))
  };
}

async function getActiveClient(clientId) {
  const { data, error } = await supabase
    .from('clients')
    .select('id, name, form_slug, meta_page_id, meta_form_id, meta_access_token, wa_business_number, wa_phone_id, wa_token, wa_template_name, wa_template_lang, wa_template_params, google_webhook_key')
    .eq('id', clientId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

router.get('/current/integrations', requireAuth, async (req, res) => {
  try {
    const client = await getActiveClient(req.auth.clientId);
    if (!client) {
      return res.status(404).json({ error: 'Active client not found.' });
    }

    res.json(serializeIntegrationSettings(client));
  } catch (error) {
    console.error('Client integrations lookup failed:', error);

    if (isMissingMetaColumnsError(error)) {
      return res.status(500).json({
        error: 'Integration setup is incomplete. Run backend/sql/setup-meta-lead-ads.sql, backend/sql/setup-whatsapp-client-config.sql, and backend/sql/setup-google-lead-form.sql in the Supabase SQL Editor, then reload this page.'
      });
    }

    if (isMetaPermissionsError(error)) {
      return res.status(500).json({
        error: 'Integration permissions are incomplete. Re-run backend/sql/setup-meta-lead-ads.sql and backend/sql/setup-whatsapp-client-config.sql in the Supabase SQL Editor, then reload this page.'
      });
    }

    res.status(500).json({ error: 'Could not load client integrations right now.' });
  }
});

router.patch('/current/integrations', requireAuth, async (req, res) => {
  const body = req.body || {};
  const updates = {};

  if (Object.prototype.hasOwnProperty.call(body, 'meta_page_id')) {
    updates.meta_page_id = cleanText(body.meta_page_id);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'meta_form_id')) {
    updates.meta_form_id = cleanText(body.meta_form_id);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'meta_access_token')) {
    updates.meta_access_token = cleanText(body.meta_access_token);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'wa_business_number')) {
    const digitsOnly = String(body.wa_business_number || '').replace(/\D/g, '');
    updates.wa_business_number = digitsOnly || null;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'wa_phone_id')) {
    updates.wa_phone_id = cleanText(body.wa_phone_id);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'wa_token')) {
    updates.wa_token = cleanText(body.wa_token);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'wa_template_name')) {
    updates.wa_template_name = cleanText(body.wa_template_name);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'wa_template_lang')) {
    updates.wa_template_lang = cleanText(body.wa_template_lang);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'wa_template_params')) {
    updates.wa_template_params = cleanText(body.wa_template_params);
  }

  if (body.clear_meta_access_token) {
    updates.meta_access_token = null;
  }

  if (body.clear_wa_token) {
    updates.wa_token = null;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'google_webhook_key')) {
    updates.google_webhook_key = cleanText(body.google_webhook_key);
  }

  if (body.clear_google_webhook_key) {
    updates.google_webhook_key = null;
  }

  if (!Object.keys(updates).length) {
    return res.status(422).json({ error: 'Provide at least one integration setting to update.' });
  }

  try {
    const previous = await getActiveClient(req.auth.clientId);

    const { data, error } = await supabase
      .from('clients')
      .update(updates)
      .eq('id', req.auth.clientId)
      .select('id, name, form_slug, meta_page_id, meta_form_id, meta_access_token, wa_business_number, wa_phone_id, wa_token, wa_template_name, wa_template_lang, wa_template_params, google_webhook_key')
      .single();

    if (error || !data) {
      throw error || new Error('Could not save client integrations.');
    }

    try {
      const previousPageId = cleanText(previous?.meta_page_id);
      const nextPageId = cleanText(data.meta_page_id);

      if (nextPageId) {
        await upsertClientFbPage({
          clientId: data.id,
          pageId: nextPageId,
          formId: data.meta_form_id,
          accessToken: data.meta_access_token
        });
        if (previousPageId && previousPageId !== nextPageId) {
          await removeClientFbPage({ clientId: data.id, pageId: previousPageId });
        }
      } else if (previousPageId) {
        await removeClientFbPage({ clientId: data.id, pageId: previousPageId });
      }
    } catch (mappingError) {
      console.error('client_fb_pages write-through failed:', mappingError.message);
    }

    res.json(serializeIntegrationSettings(data));
  } catch (error) {
    console.error('Client integrations update failed:', error);

    if (isMissingMetaColumnsError(error)) {
      return res.status(500).json({
        error: 'Integration setup is incomplete. Run backend/sql/setup-meta-lead-ads.sql and backend/sql/setup-whatsapp-client-config.sql in the Supabase SQL Editor, then try saving again.'
      });
    }

    if (isMetaPermissionsError(error)) {
      return res.status(500).json({
        error: 'Integration permissions are incomplete. Re-run backend/sql/setup-meta-lead-ads.sql and backend/sql/setup-whatsapp-client-config.sql in the Supabase SQL Editor, then try saving again.'
      });
    }

    res.status(500).json({ error: 'Could not save your integration settings right now.' });
  }
});

module.exports = router;
