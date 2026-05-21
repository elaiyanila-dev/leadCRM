const router = require('express').Router();
const supabase = require('../lib/supabase');
const { requireAuth } = require('../lib/auth');

router.get('/', requireAuth, async (req, res) => {
  const clientId = req.auth.clientId;

  // Total leads
  const { count: total } = await supabase
    .from('leads').select('*', { count: 'exact', head: true })
    .eq('client_id', clientId);

  // Hot leads
  const { count: hot } = await supabase
    .from('leads').select('*', { count: 'exact', head: true })
    .eq('client_id', clientId).eq('score', 'hot');

  // Leads by stage
  const stages = ['new', 'contacted', 'qualified', 'closed'];
  const byStage = await Promise.all(stages.map(async stage => {
    const { count } = await supabase
      .from('leads').select('*', { count: 'exact', head: true })
      .eq('client_id', clientId).eq('stage', stage);
    return { stage, count: count || 0 };
  }));

  // Leads by source
  const sources = ['facebook', 'google', 'instagram', 'manual', 'website-form'];
  const bySource = await Promise.all(sources.map(async source => {
    const { count } = await supabase
      .from('leads').select('*', { count: 'exact', head: true })
      .eq('client_id', clientId).eq('source', source);
    return { source, count: count || 0 };
  }));

  // Messages sent
  const { count: messages_sent } = await supabase
    .from('messages').select('*', { count: 'exact', head: true })
    .eq('client_id', clientId).eq('direction', 'out');

  // Messages received (replies)
  const { count: messages_in } = await supabase
    .from('messages').select('*', { count: 'exact', head: true })
    .eq('client_id', clientId).eq('direction', 'in');

  const response_rate = messages_sent > 0
    ? Math.round((messages_in / messages_sent) * 100)
    : 0;

  res.json({ total, hot, byStage, bySource, messages_sent, messages_in, response_rate });
});

module.exports = router;
