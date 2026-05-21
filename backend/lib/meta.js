const axios = require('axios');

function firstFilled(values) {
  return values.find((value) => value !== undefined && value !== null && String(value).trim() !== '');
}

function cleanText(value) {
  return String(value || '').trim();
}

function getMetaAccessToken(client = {}) {
  return cleanText(firstFilled([
    client.meta_access_token,
    client.meta_token,
    process.env.META_ACCESS_TOKEN,
    process.env.META_GRAPH_ACCESS_TOKEN
  ]));
}

function mapMetaFieldData(fieldData = []) {
  const fields = {};

  for (const field of fieldData) {
    const key = cleanText(field?.name);
    if (!key) continue;

    const firstValue = Array.isArray(field?.values) ? field.values[0] : field?.values;
    fields[key] = typeof firstValue === 'string'
      ? firstValue.trim()
      : firstValue;
  }

  return fields;
}

async function fetchMetaLeadDetails({ leadgenId, client = {} }) {
  const leadId = cleanText(leadgenId);
  if (!leadId) {
    throw new Error('Meta leadgen_id is required.');
  }

  const accessToken = getMetaAccessToken(client);
  if (!accessToken) {
    throw new Error('Meta access token is not configured for this client or server.');
  }

  const graphVersion = cleanText(process.env.META_GRAPH_VERSION) || 'v25.0';

  const { data } = await axios.get(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(leadId)}`, {
    params: {
      access_token: accessToken,
      fields: 'id,created_time,field_data,ad_id,ad_name,adset_id,campaign_id,form_id,page_id,platform,is_organic'
    },
    timeout: 15000
  });

  return data || null;
}

function getMetaLeadValues(metaLead = {}, webhookLead = {}) {
  const fields = mapMetaFieldData(metaLead.field_data || webhookLead.field_data || []);
  const sourceText = cleanText(firstFilled([
    metaLead.platform,
    webhookLead.platform,
    webhookLead.source,
    'facebook'
  ])).toLowerCase();

  return {
    fields,
    name: cleanText(firstFilled([
      fields.full_name,
      fields.name,
      [fields.first_name, fields.last_name].filter(Boolean).join(' ')
    ])) || 'Unknown',
    phone: cleanText(firstFilled([
      fields.phone_number,
      fields.phone,
      fields.mobile_number,
      fields.whatsapp_number
    ])),
    email: cleanText(fields.email),
    source: sourceText.includes('insta') ? 'instagram' : 'facebook',
    campaign: cleanText(firstFilled([
      fields.campaign,
      fields.interest,
      metaLead.ad_name,
      webhookLead.ad_name,
      metaLead.campaign_name,
      metaLead.form_name,
      webhookLead.form_name,
      webhookLead.campaign,
      `Meta form ${cleanText(firstFilled([metaLead.form_id, webhookLead.form_id])) || 'lead'}`
    ])),
    metaLeadId: cleanText(firstFilled([metaLead.id, webhookLead.leadgen_id])),
    metaPageId: cleanText(firstFilled([metaLead.page_id, webhookLead.page_id])),
    metaFormId: cleanText(firstFilled([metaLead.form_id, webhookLead.form_id])),
    metaCampaignId: cleanText(firstFilled([metaLead.campaign_id, webhookLead.campaign_id])),
    metaAdId: cleanText(firstFilled([metaLead.ad_id, webhookLead.ad_id])),
    metaAdsetId: cleanText(firstFilled([metaLead.adset_id, webhookLead.adgroup_id, webhookLead.adset_id]))
  };
}

module.exports = {
  fetchMetaLeadDetails,
  getMetaAccessToken,
  getMetaLeadValues,
  mapMetaFieldData
};
