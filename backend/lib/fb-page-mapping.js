const supabase = require('./supabase');

function cleanText(value) {
  return String(value || '').trim();
}

function isMissingTableError(error) {
  const message = String(error?.message || '');
  return /(relation|table).*client_fb_pages.*(does not exist|not found)|could not find.*client_fb_pages.*schema cache/i.test(message);
}

async function findClientByFbIdentifier({ pageId, formId }) {
  const normalizedPageId = cleanText(pageId);
  const normalizedFormId = cleanText(formId);
  if (!normalizedPageId && !normalizedFormId) return null;

  const lookups = [];
  if (normalizedPageId) lookups.push({ column: 'page_id', value: normalizedPageId });
  if (normalizedFormId) lookups.push({ column: 'form_id', value: normalizedFormId });

  for (const { column, value } of lookups) {
    const { data, error } = await supabase
      .from('client_fb_pages')
      .select('client_id, page_id, page_name, form_id, access_token, clients(*)')
      .eq(column, value)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) return null;
      console.error(`client_fb_pages lookup failed (${column}=${value}):`, error.message);
      continue;
    }

    if (data?.clients) {
      return { client: data.clients, fbPage: data };
    }
  }

  return null;
}

async function upsertClientFbPage({ clientId, pageId, formId, accessToken, pageName }) {
  const normalizedPageId = cleanText(pageId);
  if (!clientId || !normalizedPageId) return null;

  const payload = {
    client_id: clientId,
    page_id: normalizedPageId,
    page_name: cleanText(pageName) || null,
    form_id: cleanText(formId) || null,
    access_token: cleanText(accessToken) || null,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('client_fb_pages')
    .upsert(payload, { onConflict: 'page_id' })
    .select()
    .single();

  if (error) {
    if (isMissingTableError(error)) return null;
    throw new Error(`Could not upsert client_fb_pages: ${error.message}`);
  }

  return data;
}

async function removeClientFbPage({ clientId, pageId }) {
  const normalizedPageId = cleanText(pageId);
  if (!clientId || !normalizedPageId) return;

  const { error } = await supabase
    .from('client_fb_pages')
    .delete()
    .eq('client_id', clientId)
    .eq('page_id', normalizedPageId);

  if (error && !isMissingTableError(error)) {
    throw new Error(`Could not delete client_fb_pages: ${error.message}`);
  }
}

module.exports = {
  findClientByFbIdentifier,
  isMissingTableError,
  removeClientFbPage,
  upsertClientFbPage
};
