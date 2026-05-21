const router = require('express').Router();
const supabase = require('../lib/supabase');
const { buildLeadWhatsAppUrl, sendWhatsAppTemplate } = require('../lib/whatsapp');
const { getClientById, getClientByIdentifier, processNewLead, scoreLead } = require('../lib/lead-workflow');
const { getLeadByIdForClient, optionalAuth, requireAuth } = require('../lib/auth');

function cleanText(value) {
  const text = String(value || '').trim();
  return text || null;
}

function deriveLeadSource(body = {}) {
  const rawSource = cleanText(body.source) || cleanText(body.utm_source) || cleanText(body.source_platform);
  const normalizedSource = String(rawSource || '').toLowerCase();

  if (!normalizedSource) return 'manual';
  if (normalizedSource === 'ig' || normalizedSource.includes('insta')) return 'instagram-ad';
  if (normalizedSource === 'fb' || normalizedSource.includes('face') || normalizedSource.includes('meta')) {
    return 'facebook-ad';
  }

  return rawSource;
}

function deriveLeadCampaign(body = {}) {
  return cleanText(body.campaign) || cleanText(body.utm_campaign) || cleanText(body.ad_name);
}

// GET all leads
router.get('/', requireAuth, async (req, res) => {
  const { stage, score, search, page = 1, limit = 20 } = req.query;
  const clientId = req.auth.clientId;

  let query = supabase
    .from('leads')
    .select('*', { count: 'exact' })
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .range((page - 1) * limit, page * limit - 1);

  if (stage)  query = query.eq('stage', stage);
  if (score)  query = query.eq('score', score);
  if (search) query = query.ilike('name', `%${search}%`);

  const { data, error, count } = await query;
  if (error) return res.status(500).json({ error: error.message });
  res.json({ data, total: count, page: Number(page), limit: Number(limit) });
});

// GET single lead
router.get('/:id', requireAuth, async (req, res) => {
  const lead = await getLeadByIdForClient(req.params.id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Lead not found' });
  res.json(lead);
});

// POST create lead — auto scores + sends WhatsApp
router.post('/', optionalAuth, async (req, res) => {
  const { client_id: publicClientIdentifier, name, phone, email, stage } = req.body;
  const clientIdentifier = publicClientIdentifier || req.auth?.clientId;
  if (!clientIdentifier || !name || !phone)
    return res.status(422).json({ error: 'client_id, name and phone required' });

  const client = await getClientByIdentifier(clientIdentifier);
  if (!client?.id) {
    return res.status(404).json({ error: 'Client not found. Use a valid client ID or slug.' });
  }

  const leadPayload = {
    client_id: client.id,
    name,
    phone,
    email,
    source: deriveLeadSource(req.body),
    campaign: deriveLeadCampaign(req.body),
    stage: stage || 'new',
    score: 'cold',
    score_reason: 'Scoring in progress...',
    auto_wa_sent: false
  };

  // Save lead instantly
  const { data: lead, error } = await supabase
    .from('leads')
    .insert([leadPayload])
    .select().single();

  if (error) return res.status(500).json({ error: error.message });

  const whatsappRedirectUrl = buildLeadWhatsAppUrl(lead, client || {});

  // Return immediately — user doesn't wait
  res.status(201).json({
    ...lead,
    client_ref: client.form_slug || client.public_slug || client.client_slug || client.slug || client.name || client.id,
    whatsapp_redirect_url: whatsappRedirectUrl
  });

  // Run in background
  setTimeout(() => {
    processNewLead(lead, client || {})
      .then(({ score, sent }) => {
        console.log(`Lead processed: ${name} | Score: ${score} | WA: ${sent ? 'sent' : 'skipped'}`);
      })
      .catch((processError) => {
        console.error(`Lead processing failed for ${lead.id}:`, processError.message);
      });
  }, 100);
});

// PATCH update lead
router.patch('/:id', requireAuth, async (req, res) => {
  const lead = await getLeadByIdForClient(req.params.id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Lead not found' });

  const { data, error } = await supabase
    .from('leads')
    .update(req.body)
    .eq('id', req.params.id)
    .eq('client_id', req.auth.clientId)
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// DELETE lead
router.delete('/:id', requireAuth, async (req, res) => {
  const lead = await getLeadByIdForClient(req.params.id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Lead not found' });

  const { error } = await supabase
    .from('leads')
    .delete()
    .eq('id', req.params.id)
    .eq('client_id', req.auth.clientId);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// POST manually trigger score + WA for existing lead
router.post('/:id/score', requireAuth, async (req, res) => {
  const lead = await getLeadByIdForClient(req.params.id, req.auth.clientId);
  if (!lead) return res.status(404).json({ error: 'Not found' });

  const client = await getClientById(lead.client_id);

  const { score, reason } = await scoreLead(lead);
  await supabase.from('leads')
    .update({ score, score_reason: reason })
    .eq('id', req.params.id);

  const sent = await sendWhatsAppTemplate(lead, client || {});

  if (sent) {
    await supabase.from('leads')
      .update({ auto_wa_sent: true })
      .eq('id', req.params.id);
  }

  res.json({
    score,
    reason,
    wa_sent: Boolean(sent),
    whatsapp_message_id: sent?.messageId || null
  });
});

module.exports = router;
