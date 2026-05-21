const router = require('express').Router();
const supabase = require('../lib/supabase');
const { getClientByIdentifier, processNewLead } = require('../lib/lead-workflow');

function pickColumn(row, ids) {
  if (!row || !Array.isArray(row.user_column_data)) return '';
  const idsLower = ids.map((id) => String(id).toLowerCase());
  const match = row.user_column_data.find((field) => idsLower.includes(String(field.column_id || '').toLowerCase()));
  return match?.string_value ? String(match.string_value).trim() : '';
}

function parseGoogleLeadPayload(body = {}) {
  const name = pickColumn(body, ['FULL_NAME', 'FIRST_NAME']) || [pickColumn(body, ['FIRST_NAME']), pickColumn(body, ['LAST_NAME'])].filter(Boolean).join(' ').trim();
  const phone = pickColumn(body, ['PHONE_NUMBER']);
  const email = pickColumn(body, ['EMAIL']);

  return {
    name: name || '',
    phone: phone || '',
    email: email || '',
    googleKey: body.google_key ? String(body.google_key).trim() : '',
    formId: body.form_id ? String(body.form_id) : '',
    campaignId: body.campaign_id ? String(body.campaign_id) : '',
    isTest: Boolean(body.is_test),
    metaLeadId: body.lead_id ? String(body.lead_id) : ''
  };
}

router.get('/:clientSlug', (req, res) => {
  res.status(200).json({ ok: true, message: 'Google Lead Form webhook endpoint. POST with JSON payload.' });
});

router.post('/:clientSlug', async (req, res) => {
  const slug = String(req.params.clientSlug || '').trim();
  if (!slug) return res.status(400).json({ error: 'Missing client slug.' });

  const client = await getClientByIdentifier(slug);
  if (!client?.id) {
    return res.status(404).json({ error: 'Unknown client slug.' });
  }

  const expectedKey = String(client.google_webhook_key || '').trim();
  if (!expectedKey) {
    return res.status(403).json({ error: 'Google webhook is not configured for this client. Set a webhook key in Integrations.' });
  }

  const parsed = parseGoogleLeadPayload(req.body || {});

  if (!parsed.googleKey || parsed.googleKey !== expectedKey) {
    return res.status(401).json({ error: 'Invalid google_key.' });
  }

  if (!parsed.name && !parsed.phone) {
    return res.status(422).json({ error: 'Payload missing name and phone.' });
  }

  if (parsed.isTest) {
    return res.status(200).json({ ok: true, test: true });
  }

  if (parsed.metaLeadId) {
    const { data: existing } = await supabase
      .from('leads')
      .select('id')
      .eq('client_id', client.id)
      .eq('meta_lead_id', parsed.metaLeadId)
      .maybeSingle();

    if (existing) {
      return res.status(200).json({ ok: true, deduped: true, lead_id: existing.id });
    }
  }

  const { data: lead, error } = await supabase
    .from('leads')
    .insert([{
      client_id: client.id,
      name: parsed.name || 'Google Lead',
      phone: parsed.phone || '',
      email: parsed.email || null,
      source: 'google',
      campaign: parsed.campaignId || null,
      stage: 'new',
      score: 'cold',
      score_reason: 'Scoring in progress...',
      auto_wa_sent: false,
      meta_lead_id: parsed.metaLeadId || null,
      meta_form_id: parsed.formId || null
    }])
    .select()
    .single();

  if (error || !lead) {
    console.error('Google lead insert failed:', error?.message);
    return res.status(500).json({ error: 'Could not save lead.' });
  }

  res.status(200).json({ ok: true, lead_id: lead.id });

  setTimeout(() => {
    processNewLead(lead, client)
      .then((result) => {
        console.log(`Google lead processed: ${lead.name} | Score: ${result?.score ?? 'n/a'} | WA: ${result?.sent ? 'sent' : 'skipped'}`);
      })
      .catch((err) => {
        console.error(`Google lead post-processing failed for ${lead.id}:`, err.message);
      });
  }, 100);
});

module.exports = router;
