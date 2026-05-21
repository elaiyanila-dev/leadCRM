import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import api from '../lib/api'
import { getApiErrorMessage } from '../lib/api-error'

function cleanText(value) {
  return String(value || '').trim()
}

function getTrackedSource(searchParams) {
  return cleanText(
    searchParams.get('source')
    || searchParams.get('utm_source')
    || searchParams.get('src')
  )
}

function getTrackedCampaign(searchParams) {
  return cleanText(
    searchParams.get('campaign')
    || searchParams.get('utm_campaign')
    || searchParams.get('ad_name')
  )
}

function normalizeLeadSource(rawSource) {
  const source = cleanText(rawSource).toLowerCase()

  if (!source) return 'website-form'
  if (source === 'ig' || source.includes('insta')) return 'instagram-ad'
  if (source === 'fb' || source.includes('face') || source.includes('meta')) return 'facebook-ad'

  return source
}

export default function LeadForm() {
  const { clientId: routeClientId } = useParams()
  const [searchParams] = useSearchParams()
  const trackedSource = getTrackedSource(searchParams)
  const trackedCampaign = getTrackedCampaign(searchParams)
  const [form, setForm] = useState(() => ({ name: '', phone: '', email: '', campaign: trackedCampaign }))
  const [status, setStatus] = useState('idle') // idle | sending | done | error
  const [error, setError] = useState('')
  const [redirectUrl, setRedirectUrl] = useState('')
  const clientRef = routeClientId || searchParams.get('client_id') || searchParams.get('client') || ''

  const update = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  useEffect(() => {
    if (status !== 'done' || !redirectUrl) return undefined

    const timer = window.setTimeout(() => {
      window.location.assign(redirectUrl)
    }, 1200)

    return () => window.clearTimeout(timer)
  }, [redirectUrl, status])

  async function submit(e) {
    e.preventDefault()
    if (!clientRef) {
      setStatus('error')
      setError('Client link is missing. Open this form with a valid client ID or slug.')
      return
    }
    setStatus('sending')
    setError('')
    try {
      const { data } = await api.post('/api/leads', {
        client_id: clientRef,
        name: form.name,
        phone: form.phone,
        email: form.email || null,
        campaign: form.campaign || trackedCampaign || null,
        source: normalizeLeadSource(trackedSource),
        stage: 'new'
      })
      setRedirectUrl(data.whatsapp_redirect_url || '')
      setStatus('done')
      setForm({ name: '', phone: '', email: '', campaign: trackedCampaign })
    } catch (err) {
      setStatus('error')
      setRedirectUrl('')
      setError(getApiErrorMessage(err, 'Something went wrong. Please try again.'))
    }
  }

  if (status === 'done') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8 text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-green-100 flex items-center justify-center">
            <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold mb-2">Thanks! We got your details.</h2>
          <p className="text-gray-600 mb-6">
            {redirectUrl
              ? 'Opening WhatsApp so you can continue the conversation there.'
              : "Check your WhatsApp — our team will reach out shortly."}
          </p>
          {redirectUrl && (
            <a
              href={redirectUrl}
              className="inline-flex items-center justify-center mb-4 text-blue-600 hover:underline text-sm font-medium"
            >
              Open WhatsApp now
            </a>
          )}
          <button
            onClick={() => {
              setStatus('idle')
              setRedirectUrl('')
            }}
            className="text-blue-600 hover:underline text-sm"
          >
            Submit another
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 py-12">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8">
        <h1 className="text-3xl font-bold mb-2">Get in touch</h1>
        <p className="text-gray-600 mb-6">Fill the form, save your details in our CRM, and continue on WhatsApp right away.</p>

        <div className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 mb-4">
          Form link: {clientRef || 'missing'}
        </div>

        {(trackedSource || trackedCampaign) && (
          <div className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 mb-4">
            {trackedSource ? `Ad source: ${normalizeLeadSource(trackedSource)}` : 'Ad source detected'}
            {trackedCampaign ? ` • Campaign: ${trackedCampaign}` : ''}
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">Full name *</label>
            <input
              required
              value={form.name}
              onChange={update('name')}
              className="w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Jane Doe"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Phone (with country code) *</label>
            <input
              required
              type="tel"
              value={form.phone}
              onChange={update('phone')}
              className="w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="+91 98765 43210"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={update('email')}
              className="w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="jane@example.com"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">What are you interested in?</label>
            <input
              value={form.campaign}
              onChange={update('campaign')}
              className="w-full border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="e.g. Pricing, Demo, Product info"
            />
          </div>

          {error && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={status === 'sending'}
            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-semibold rounded-lg py-3 transition"
          >
            {status === 'sending' ? 'Submitting…' : 'Submit'}
          </button>
        </form>
      </div>
    </div>
  )
}
