import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import api from '../lib/api'
import { getApiErrorMessage } from '../lib/api-error'

function buildWebhookUrl(path) {
  try {
    return new URL(path, api.defaults.baseURL || window.location.origin).toString()
  } catch (_error) {
    return ''
  }
}

function isLocalWebhook(url) {
  return /localhost|127\.0\.0\.1/i.test(String(url || ''))
}

export default function Integrations() {
  const { activeClient } = useAuth()
  const queryClient = useQueryClient()
  const [form, setForm] = useState({
    metaPageId: '',
    metaFormId: '',
    metaAccessToken: '',
    whatsappBusinessNumber: '',
    whatsappPhoneId: '',
    whatsappToken: '',
    whatsappTemplateName: '',
    whatsappTemplateLang: '',
    whatsappTemplateParams: '',
    googleWebhookKey: ''
  })
  const [feedback, setFeedback] = useState({ scope: '', message: '' })

  const metaWebhookUrl = useMemo(() => buildWebhookUrl('/webhook/facebook'), [])
  const whatsappWebhookUrl = useMemo(() => buildWebhookUrl('/webhook/whatsapp'), [])
  const publicFormUrl = activeClient?.formSlug && typeof window !== 'undefined'
    ? `${window.location.origin}/lead-form/${activeClient.formSlug}`
    : ''
  const facebookAdUrl = publicFormUrl
    ? `${publicFormUrl}?utm_source=facebook&utm_campaign=your-campaign`
    : ''
  const instagramAdUrl = publicFormUrl
    ? `${publicFormUrl}?utm_source=instagram&utm_campaign=your-campaign`
    : ''

  const { data, isLoading, error } = useQuery({
    queryKey: ['client-integrations', activeClient?.id],
    queryFn: () => api.get('/api/clients/current/integrations').then((response) => response.data),
    enabled: !!activeClient?.id
  })

  useEffect(() => {
    if (!data) return

    setForm({
      metaPageId: data.metaPageId || '',
      metaFormId: data.metaFormId || '',
      metaAccessToken: '',
      whatsappBusinessNumber: data.whatsappBusinessNumber || '',
      whatsappPhoneId: data.whatsappPhoneId || '',
      whatsappToken: '',
      whatsappTemplateName: data.whatsappTemplateName || '',
      whatsappTemplateLang: data.whatsappTemplateLang || '',
      whatsappTemplateParams: data.whatsappTemplateParams || '',
      googleWebhookKey: ''
    })
  }, [data])

  const saveMutation = useMutation({
    mutationFn: ({ payload }) => api.patch('/api/clients/current/integrations', payload).then((response) => response.data),
    onSuccess: (payload, variables) => {
      setFeedback({ scope: variables.scope, message: 'Integration settings saved.' })
      setForm((current) => ({
        ...current,
        metaPageId: payload.metaPageId || '',
        metaFormId: payload.metaFormId || '',
        metaAccessToken: '',
        whatsappBusinessNumber: payload.whatsappBusinessNumber || '',
        whatsappPhoneId: payload.whatsappPhoneId || '',
        whatsappToken: '',
        whatsappTemplateName: payload.whatsappTemplateName || '',
        whatsappTemplateLang: payload.whatsappTemplateLang || '',
        whatsappTemplateParams: payload.whatsappTemplateParams || '',
        googleWebhookKey: ''
      }))
      queryClient.setQueryData(['client-integrations', activeClient?.id], payload)
    }
  })

  const clearMetaTokenMutation = useMutation({
    mutationFn: () => api.patch('/api/clients/current/integrations', { clear_meta_access_token: true }).then((response) => response.data),
    onSuccess: (payload) => {
      setFeedback({ scope: 'meta', message: 'Saved Meta access token cleared for this workspace.' })
      setForm((current) => ({ ...current, metaAccessToken: '' }))
      queryClient.setQueryData(['client-integrations', activeClient?.id], payload)
    }
  })

  const clearWhatsAppTokenMutation = useMutation({
    mutationFn: () => api.patch('/api/clients/current/integrations', { clear_wa_token: true }).then((response) => response.data),
    onSuccess: (payload) => {
      setFeedback({ scope: 'whatsapp', message: 'Saved WhatsApp access token cleared for this workspace.' })
      setForm((current) => ({ ...current, whatsappToken: '' }))
      queryClient.setQueryData(['client-integrations', activeClient?.id], payload)
    }
  })

  const clearGoogleKeyMutation = useMutation({
    mutationFn: () => api.patch('/api/clients/current/integrations', { clear_google_webhook_key: true }).then((response) => response.data),
    onSuccess: (payload) => {
      setFeedback({ scope: 'google', message: 'Saved Google webhook key cleared for this workspace.' })
      setForm((current) => ({ ...current, googleWebhookKey: '' }))
      queryClient.setQueryData(['client-integrations', activeClient?.id], payload)
    }
  })

  const resetClientFeedback = useEffectEvent(() => {
    setFeedback({ scope: '', message: '' })
    saveMutation.reset()
    clearMetaTokenMutation.reset()
    clearWhatsAppTokenMutation.reset()
    clearGoogleKeyMutation.reset()
  })

  useEffect(() => {
    resetClientFeedback()
  }, [activeClient?.id])

  function clearSectionFeedback(scope) {
    if (feedback.scope === scope) {
      setFeedback({ scope: '', message: '' })
    }

    if (saveMutation.variables?.scope === scope) {
      saveMutation.reset()
    }

    if (scope === 'meta') {
      clearMetaTokenMutation.reset()
    }

    if (scope === 'whatsapp') {
      clearWhatsAppTokenMutation.reset()
    }

    if (scope === 'google') {
      clearGoogleKeyMutation.reset()
    }
  }

  function updateField(key, scope) {
    return (event) => {
      clearSectionFeedback(scope)
      setForm((current) => ({ ...current, [key]: event.target.value }))
    }
  }

  function handleMetaSave(event) {
    event.preventDefault()
    clearSectionFeedback('meta')

    const payload = {
      meta_page_id: form.metaPageId,
      meta_form_id: form.metaFormId
    }

    if (form.metaAccessToken.trim()) {
      payload.meta_access_token = form.metaAccessToken
    }

    saveMutation.mutate({ scope: 'meta', payload })
  }

  function handleGoogleSave(event) {
    event.preventDefault()
    clearSectionFeedback('google')
    if (!form.googleWebhookKey.trim()) {
      setFeedback({ scope: 'google', message: 'Enter a Google webhook key first.' })
      return
    }
    saveMutation.mutate({ scope: 'google', payload: { google_webhook_key: form.googleWebhookKey } })
  }

  function handleWhatsAppSave(event) {
    event.preventDefault()
    clearSectionFeedback('whatsapp')

    const payload = {
      wa_business_number: form.whatsappBusinessNumber,
      wa_phone_id: form.whatsappPhoneId,
      wa_template_name: form.whatsappTemplateName,
      wa_template_lang: form.whatsappTemplateLang,
      wa_template_params: form.whatsappTemplateParams
    }

    if (form.whatsappToken.trim()) {
      payload.wa_token = form.whatsappToken
    }

    saveMutation.mutate({ scope: 'whatsapp', payload })
  }

  const statusError = error ? getApiErrorMessage(error, 'Could not load integrations right now.') : ''
  const mutationError = saveMutation.error ? getApiErrorMessage(saveMutation.error, 'Could not save integrations right now.') : ''
  const clearMetaError = clearMetaTokenMutation.error ? getApiErrorMessage(clearMetaTokenMutation.error, 'Could not clear the saved Meta token right now.') : ''
  const clearWhatsAppError = clearWhatsAppTokenMutation.error ? getApiErrorMessage(clearWhatsAppTokenMutation.error, 'Could not clear the saved WhatsApp token right now.') : ''
  const clearGoogleError = clearGoogleKeyMutation.error ? getApiErrorMessage(clearGoogleKeyMutation.error, 'Could not clear the saved Google webhook key right now.') : ''
  const activeSaveScope = saveMutation.variables?.scope || ''
  const metaFeedback = feedback.scope === 'meta' ? feedback.message : ''
  const whatsappFeedback = feedback.scope === 'whatsapp' ? feedback.message : ''
  const googleFeedback = feedback.scope === 'google' ? feedback.message : ''
  const metaMutationError = activeSaveScope === 'meta' ? mutationError : ''
  const whatsappMutationError = activeSaveScope === 'whatsapp' ? mutationError : ''
  const googleMutationError = activeSaveScope === 'google' ? mutationError : ''
  const tokenReady = Boolean(data?.hasMetaAccessToken || data?.usesDefaultMetaAccessToken)
  const mappingReady = Boolean((data?.metaPageId || form.metaPageId) && (data?.metaFormId || form.metaFormId))
  const whatsappBusinessReady = Boolean((data?.whatsappBusinessNumber || form.whatsappBusinessNumber))
  const whatsappPhoneIdReady = Boolean((data?.whatsappPhoneId || form.whatsappPhoneId || data?.usesDefaultWhatsAppPhoneId))
  const whatsappTokenReady = Boolean(data?.hasWhatsAppToken || data?.usesDefaultWhatsAppToken)
  const googleKeyReady = Boolean(data?.hasGoogleWebhookKey)
  const googleWebhookUrl = activeClient?.formSlug
    ? buildWebhookUrl(`/webhook/google/${activeClient.formSlug}`)
    : ''
  const anyBusy = saveMutation.isPending || clearMetaTokenMutation.isPending || clearWhatsAppTokenMutation.isPending || clearGoogleKeyMutation.isPending || isLoading

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Integrations</h1>
          <p className="page-sub">Connect Meta Lead Ads, WhatsApp Cloud API, and Google lead forms to this workspace.</p>
        </div>
      </div>

      {statusError && <div className="auth-error" style={{ marginBottom: 20 }}>{statusError}</div>}

      <div className="integration-grid">
        <section className="chart-card integration-card">
          <div className="chart-title">Meta Lead Ads</div>
          <p className="integration-copy">
            Use this when you want a native Facebook or Instagram instant form. Meta sends a webhook with a
            `leadgen_id`, and this app fetches the full lead details before saving them into your CRM. This flow can
            auto-send a WhatsApp template after the lead arrives, but it does not control the user browser, so it
            cannot redirect the person into WhatsApp for you.
          </p>

          <div className="integration-status-list">
            <div className="integration-status-row">
              <span>Webhook URL</span>
              <span className={`integration-pill ${metaWebhookUrl && !isLocalWebhook(metaWebhookUrl) ? 'ready' : 'warn'}`}>
                {metaWebhookUrl && !isLocalWebhook(metaWebhookUrl) ? 'Public-ready' : 'Needs public HTTPS'}
              </span>
            </div>
            <div className="integration-code">{metaWebhookUrl || 'Set VITE_API_URL to see the callback URL.'}</div>

            <div className="integration-status-row">
              <span>Page + form mapping</span>
              <span className={`integration-pill ${mappingReady ? 'ready' : 'warn'}`}>
                {mappingReady ? 'Saved' : 'Missing'}
              </span>
            </div>

            <div className="integration-status-row">
              <span>Lead retrieval token</span>
              <span className={`integration-pill ${tokenReady ? 'ready' : 'warn'}`}>
                {tokenReady ? (data?.hasMetaAccessToken ? 'Client override saved' : 'Server default detected') : 'Missing'}
              </span>
            </div>
          </div>

          {metaWebhookUrl && isLocalWebhook(metaWebhookUrl) && (
            <div className="integration-alert integration-alert-warn">
              Meta cannot call `localhost`. Before you add the webhook in Meta, expose your backend on a public HTTPS
              URL using your deployment URL, `ngrok`, or Cloudflare Tunnel.
            </div>
          )}

          {publicFormUrl && (
            <div className="integration-alert integration-alert-info">
              Website fallback: if you want traffic ads, bio links, or story links to open your own form instead of a
              Meta instant form, use {publicFormUrl}. That route saves the lead in CRM and then redirects the visitor
              to WhatsApp in the browser.
            </div>
          )}
        </section>

        <section className="chart-card integration-card">
          <div className="chart-title">Meta Workspace Mapping</div>
          <form className="integration-form" onSubmit={handleMetaSave}>
            <div className="form-group">
              <label htmlFor="meta-page-id">Meta Page ID</label>
              <input
                id="meta-page-id"
                className="input"
                value={form.metaPageId}
                onChange={updateField('metaPageId', 'meta')}
                autoComplete="off"
                inputMode="numeric"
                placeholder="e.g. 123456789012345"
              />
            </div>

            <div className="form-group">
              <label htmlFor="meta-form-id">Meta Form ID</label>
              <input
                id="meta-form-id"
                className="input"
                value={form.metaFormId}
                onChange={updateField('metaFormId', 'meta')}
                autoComplete="off"
                inputMode="numeric"
                placeholder="e.g. 987654321098765"
              />
            </div>

            <div className="form-group">
              <label htmlFor="meta-access-token">Meta Access Token Override</label>
              <input
                id="meta-access-token"
                className="input"
                type="password"
                autoComplete="new-password"
                value={form.metaAccessToken}
                onChange={updateField('metaAccessToken', 'meta')}
                placeholder={data?.hasMetaAccessToken ? 'Leave blank to keep the saved token' : 'Leave blank to use META_ACCESS_TOKEN from the server'}
              />
              <div className="integration-helper">
                Save a page or system-user token here only if you do not want to rely on the backend
                `META_ACCESS_TOKEN` environment variable.
              </div>
            </div>

            {(metaFeedback || metaMutationError || clearMetaError) && (
              <div className={`auth-error ${metaFeedback ? 'integration-success' : ''}`}>
                {metaFeedback || metaMutationError || clearMetaError}
              </div>
            )}

            <div className="integration-actions">
              <button className="btn btn-primary" type="submit" disabled={anyBusy}>
                {saveMutation.isPending && activeSaveScope === 'meta' ? 'Saving...' : 'Save Meta Settings'}
              </button>
              {data?.hasMetaAccessToken && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => {
                    clearSectionFeedback('meta')
                    clearMetaTokenMutation.mutate()
                  }}
                  disabled={anyBusy}
                >
                  {clearMetaTokenMutation.isPending ? 'Clearing...' : 'Clear Saved Token'}
                </button>
              )}
            </div>
          </form>
        </section>
      </div>

      <div className="integration-grid" style={{ marginTop: 20 }}>
        <section className="chart-card integration-card">
          <div className="chart-title">WhatsApp Cloud API</div>
          <p className="integration-copy">
            Use this when you want real two-way WhatsApp chat inside CRM. Your backend receives inbound replies through a
            WhatsApp webhook and sends outbound agent messages through the Cloud API.
          </p>

          <div className="integration-status-list">
            <div className="integration-status-row">
              <span>Webhook URL</span>
              <span className={`integration-pill ${whatsappWebhookUrl && !isLocalWebhook(whatsappWebhookUrl) ? 'ready' : 'warn'}`}>
                {whatsappWebhookUrl && !isLocalWebhook(whatsappWebhookUrl) ? 'Public-ready' : 'Needs public HTTPS'}
              </span>
            </div>
            <div className="integration-code">{whatsappWebhookUrl || 'Set VITE_API_URL to see the callback URL.'}</div>

            <div className="integration-status-row">
              <span>Business number</span>
              <span className={`integration-pill ${whatsappBusinessReady ? 'ready' : 'warn'}`}>
                {whatsappBusinessReady ? 'Saved' : 'Missing'}
              </span>
            </div>

            <div className="integration-status-row">
              <span>Phone number ID</span>
              <span className={`integration-pill ${whatsappPhoneIdReady ? 'ready' : 'warn'}`}>
                {whatsappPhoneIdReady ? (data?.whatsappPhoneId ? 'Client override saved' : 'Server default detected') : 'Missing'}
              </span>
            </div>

            <div className="integration-status-row">
              <span>Cloud API token</span>
              <span className={`integration-pill ${whatsappTokenReady ? 'ready' : 'warn'}`}>
                {whatsappTokenReady ? (data?.hasWhatsAppToken ? 'Client override saved' : 'Server default detected') : 'Missing'}
              </span>
            </div>
          </div>

          {whatsappWebhookUrl && isLocalWebhook(whatsappWebhookUrl) && (
            <div className="integration-alert integration-alert-warn">
              WhatsApp also cannot call `localhost`. Use your public backend URL, `ngrok`, or Cloudflare Tunnel before
              you verify the webhook in Meta.
            </div>
          )}
        </section>

        <section className="chart-card integration-card">
          <div className="chart-title">WhatsApp Workspace Settings</div>
          <form className="integration-form" onSubmit={handleWhatsAppSave}>
            <div className="form-group">
              <label htmlFor="whatsapp-business-number">Business WhatsApp Number</label>
              <input
                id="whatsapp-business-number"
                className="input"
                value={form.whatsappBusinessNumber}
                onChange={updateField('whatsappBusinessNumber', 'whatsapp')}
                autoComplete="off"
                inputMode="tel"
                placeholder="e.g. 919876543210"
              />
              <div className="integration-helper">
                Used for public form redirects and as a fallback when matching inbound WhatsApp replies.
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="whatsapp-phone-id">WhatsApp Phone Number ID</label>
              <input
                id="whatsapp-phone-id"
                className="input"
                value={form.whatsappPhoneId}
                onChange={updateField('whatsappPhoneId', 'whatsapp')}
                autoComplete="off"
                placeholder={data?.usesDefaultWhatsAppPhoneId ? 'Leave blank to use WA_PHONE_NUMBER_ID from the server' : 'e.g. 123456789012345'}
              />
              <div className="integration-helper">
                Use the Phone Number ID from Meta WhatsApp Manager. Do not paste your public WhatsApp number, Page ID,
                form ID, or WhatsApp Business Account ID here. If this override is wrong, clear it and save to fall
                back to the backend `WA_PHONE_NUMBER_ID`.
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="whatsapp-access-token">WhatsApp Access Token Override</label>
              <input
                id="whatsapp-access-token"
                className="input"
                type="password"
                autoComplete="new-password"
                value={form.whatsappToken}
                onChange={updateField('whatsappToken', 'whatsapp')}
                placeholder={data?.hasWhatsAppToken ? 'Leave blank to keep the saved token' : 'Leave blank to use WA_ACCESS_TOKEN from the server'}
              />
              <div className="integration-helper">
                A saved workspace override takes priority over the backend `WA_ACCESS_TOKEN`. If sends start failing after
                a token change, clear the saved override here so the server default can be used again.
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="whatsapp-template-name">Auto Reply Template Name</label>
              <input
                id="whatsapp-template-name"
                className="input"
                value={form.whatsappTemplateName}
                onChange={updateField('whatsappTemplateName', 'whatsapp')}
                autoComplete="off"
                placeholder="e.g. hello_world"
              />
            </div>

            <div className="form-group">
              <label htmlFor="whatsapp-template-lang">Template Language</label>
              <input
                id="whatsapp-template-lang"
                className="input"
                value={form.whatsappTemplateLang}
                onChange={updateField('whatsappTemplateLang', 'whatsapp')}
                autoComplete="off"
                placeholder="e.g. en_US"
              />
            </div>

            <div className="form-group">
              <label htmlFor="whatsapp-template-params">Template Params</label>
              <input
                id="whatsapp-template-params"
                className="input"
                value={form.whatsappTemplateParams}
                onChange={updateField('whatsappTemplateParams', 'whatsapp')}
                autoComplete="off"
                placeholder="e.g. name,campaign,business_name"
              />
              <div className="integration-helper">
                Optional comma-separated keys used to fill your WhatsApp template body placeholders.
              </div>
            </div>

            {(whatsappFeedback || whatsappMutationError || clearWhatsAppError) && (
              <div className={`auth-error ${whatsappFeedback ? 'integration-success' : ''}`}>
                {whatsappFeedback || whatsappMutationError || clearWhatsAppError}
              </div>
            )}

            <div className="integration-actions">
              <button className="btn btn-primary" type="submit" disabled={anyBusy}>
                {saveMutation.isPending && activeSaveScope === 'whatsapp' ? 'Saving...' : 'Save WhatsApp Settings'}
              </button>
              {data?.hasWhatsAppToken && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => {
                    clearSectionFeedback('whatsapp')
                    clearWhatsAppTokenMutation.mutate()
                  }}
                  disabled={anyBusy}
                >
                  {clearWhatsAppTokenMutation.isPending ? 'Clearing...' : 'Clear Saved Token'}
                </button>
              )}
            </div>
          </form>
        </section>
      </div>

      <div className="integration-grid" style={{ marginTop: 20 }}>
        <section className="chart-card integration-card">
          <div className="chart-title">Google Lead Form</div>
          <p className="integration-copy">
            Use this when your Google Ads campaign has a Lead Form Asset. Google posts each new lead to a webhook URL you give them. Each lead is signed with a shared key that this workspace stores below.
          </p>

          <div className="integration-status-list">
            <div className="integration-status-row">
              <span>Webhook URL</span>
              <span className={`integration-pill ${googleWebhookUrl && !isLocalWebhook(googleWebhookUrl) ? 'ready' : 'warn'}`}>
                {googleWebhookUrl && !isLocalWebhook(googleWebhookUrl) ? 'Public-ready' : 'Needs public HTTPS'}
              </span>
            </div>
            <div className="integration-code">{googleWebhookUrl || 'Save a form slug to see the callback URL.'}</div>

            <div className="integration-status-row">
              <span>Shared key</span>
              <span className={`integration-pill ${googleKeyReady ? 'ready' : 'warn'}`}>
                {googleKeyReady ? 'Saved' : 'Missing'}
              </span>
            </div>
          </div>

          {googleWebhookUrl && isLocalWebhook(googleWebhookUrl) && (
            <div className="integration-alert integration-alert-warn">
              Google cannot call `localhost`. Use your public backend URL, `ngrok`, or Cloudflare Tunnel before pasting this URL into Google Ads.
            </div>
          )}
        </section>

        <section className="chart-card integration-card">
          <div className="chart-title">Google Workspace Settings</div>
          <form className="integration-form" onSubmit={handleGoogleSave}>
            <div className="form-group">
              <label htmlFor="google-webhook-key">Google Webhook Key</label>
              <input
                id="google-webhook-key"
                className="input"
                type="password"
                autoComplete="new-password"
                value={form.googleWebhookKey}
                onChange={updateField('googleWebhookKey', 'google')}
                placeholder={data?.hasGoogleWebhookKey ? 'Leave blank to keep the saved key' : 'Any strong random string — paste the same value into Google Lead Form setup'}
              />
              <div className="integration-helper">
                Configure this same string in your Google Lead Form Asset webhook setup (the `Key` field). Incoming requests with a mismatched `google_key` are rejected with 401.
              </div>
            </div>

            {(googleFeedback || googleMutationError || clearGoogleError) && (
              <div className={`auth-error ${googleFeedback ? 'integration-success' : ''}`}>
                {googleFeedback || googleMutationError || clearGoogleError}
              </div>
            )}

            <div className="integration-actions">
              <button className="btn btn-primary" type="submit" disabled={anyBusy}>
                {saveMutation.isPending && activeSaveScope === 'google' ? 'Saving...' : 'Save Google Settings'}
              </button>
              {data?.hasGoogleWebhookKey && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  onClick={() => {
                    clearSectionFeedback('google')
                    clearGoogleKeyMutation.mutate()
                  }}
                  disabled={anyBusy}
                >
                  {clearGoogleKeyMutation.isPending ? 'Clearing...' : 'Clear Saved Key'}
                </button>
              )}
            </div>
          </form>
        </section>
      </div>

      <section className="chart-card integration-card" style={{ marginTop: 20 }}>
        <div className="chart-title">Website Ads + WhatsApp Redirect</div>
        <p className="integration-copy">
          Use this when your Facebook or Instagram ad should open your own lead form, save the lead in CRM, and then
          redirect the visitor to WhatsApp right after they submit.
        </p>

        <div className="integration-status-list">
          <div className="integration-status-row">
            <span>Public lead form</span>
            <span className={`integration-pill ${publicFormUrl ? 'ready' : 'warn'}`}>
              {publicFormUrl ? 'Ready' : 'Missing form slug'}
            </span>
          </div>
          {publicFormUrl && <div className="integration-code">{publicFormUrl}</div>}
        </div>

        {facebookAdUrl && (
          <>
            <div className="integration-helper" style={{ marginTop: 12 }}>Facebook ad destination example</div>
            <div className="integration-code">{facebookAdUrl}</div>
          </>
        )}

        {instagramAdUrl && (
          <>
            <div className="integration-helper" style={{ marginTop: 12 }}>Instagram ad destination example</div>
            <div className="integration-code">{instagramAdUrl}</div>
          </>
        )}

        <div className="integration-alert integration-alert-info" style={{ marginTop: 16 }}>
          Replace `your-campaign` with the real ad campaign name. The form will save the lead with source
          `facebook-ad` or `instagram-ad`, keep the campaign in CRM, and then open WhatsApp for the visitor.
        </div>
      </section>

      <section className="chart-card integration-card" style={{ marginTop: 20 }}>
        <div className="chart-title">Meta Checklist</div>
        <div className="integration-steps">
          <div className="integration-step">1. In Meta App Dashboard, add the `Webhooks` product and subscribe the `Page` object to `leadgen`.</div>
          <div className="integration-step">2. Use the callback URL shown above and verify it with your backend `META_VERIFY_TOKEN`.</div>
          <div className="integration-step">3. Subscribe your page to the app and make sure the access token has lead retrieval access for that page.</div>
          <div className="integration-step">4. Save the Meta Page ID and Meta Form ID for this workspace so webhook leads route into the right CRM client.</div>
          <div className="integration-step">5. Send a Meta test lead. It should appear in Pipeline with source `facebook` or `instagram`, then your WhatsApp automation will continue from there.</div>
        </div>
      </section>

      <section className="chart-card integration-card" style={{ marginTop: 20 }}>
        <div className="chart-title">Google Checklist</div>
        <div className="integration-steps">
          <div className="integration-step">1. In Google Ads, create or edit a Lead Form Asset for the campaign that should feed this workspace.</div>
          <div className="integration-step">2. Copy the webhook URL shown above into the Google webhook setup and keep it on public HTTPS.</div>
          <div className="integration-step">3. Generate a strong shared key, save it in this workspace, and paste the same value into Google&apos;s webhook `Key` field.</div>
          <div className="integration-step">4. Send a Google test lead. Test payloads should return `ok: true` without creating a real CRM lead.</div>
          <div className="integration-step">5. Send a real lead next. It should land in Pipeline with source `google`, and the normal scoring and WhatsApp automation should continue from there.</div>
        </div>
      </section>

      <section className="chart-card integration-card" style={{ marginTop: 20 }}>
        <div className="chart-title">WhatsApp Checklist</div>
        <div className="integration-steps">
          <div className="integration-step">1. In Meta App Dashboard, add the `WhatsApp` product and copy the real Phone Number ID for this number.</div>
          <div className="integration-step">2. Save the public callback URL shown above as your WhatsApp webhook, then verify it with `WA_WEBHOOK_VERIFY_TOKEN` or `META_VERIFY_TOKEN`.</div>
          <div className="integration-step">3. Subscribe the webhook to the `messages` field so inbound customer replies and delivery statuses reach your backend.</div>
          <div className="integration-step">4. Save the business WhatsApp number, phone number ID, and optional access token override for this workspace.</div>
          <div className="integration-step">5. Send a message from a real phone to your WhatsApp business number. It should create or update a lead and appear in Inbox within a few seconds.</div>
        </div>
      </section>
    </div>
  )
}
