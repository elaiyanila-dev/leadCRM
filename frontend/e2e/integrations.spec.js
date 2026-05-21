import process from 'node:process'
import { expect, test } from '@playwright/test'

const API_ORIGIN = process.env.PLAYWRIGHT_API_URL || 'https://api.example.test'
const AUTH_TOKEN = 'e2e-auth-token'

const sessionPayload = {
  user: {
    id: 'user-1',
    fullName: 'Asha Rao',
    email: 'asha@example.com'
  },
  activeClient: {
    id: 'client-1',
    name: 'Acme Solar',
    formSlug: 'acme-solar',
    whatsappNumber: '919876543210'
  },
  memberships: [
    {
      role: 'owner',
      client: {
        id: 'client-1',
        name: 'Acme Solar',
        formSlug: 'acme-solar',
        whatsappNumber: '919876543210'
      }
    }
  ]
}

const integrationPayload = {
  client: {
    id: 'client-1',
    name: 'Acme Solar',
    formSlug: 'acme-solar'
  },
  metaPageId: '123456789012345',
  metaFormId: '987654321098765',
  hasMetaAccessToken: true,
  usesDefaultMetaAccessToken: false,
  whatsappBusinessNumber: '919876543210',
  whatsappPhoneId: '456789012345678',
  whatsappTemplateName: 'hello_world',
  whatsappTemplateLang: 'en_US',
  whatsappTemplateParams: 'name,campaign,business_name',
  hasWhatsAppToken: true,
  usesDefaultWhatsAppToken: false,
  usesDefaultWhatsAppPhoneId: false,
  hasGoogleWebhookKey: false
}

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
  'access-control-allow-headers': 'authorization,content-type'
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function jsonResponse(body, status = 200) {
  return {
    status,
    contentType: 'application/json',
    headers: corsHeaders,
    body: JSON.stringify(body)
  }
}

function applyIntegrationPatch(current, patch) {
  const next = { ...current }

  if (Object.prototype.hasOwnProperty.call(patch, 'meta_page_id')) {
    next.metaPageId = String(patch.meta_page_id || '').trim()
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'meta_form_id')) {
    next.metaFormId = String(patch.meta_form_id || '').trim()
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'meta_access_token')) {
    next.hasMetaAccessToken = Boolean(String(patch.meta_access_token || '').trim())
  }

  if (patch.clear_meta_access_token) {
    next.hasMetaAccessToken = false
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'wa_business_number')) {
    next.whatsappBusinessNumber = String(patch.wa_business_number || '').replace(/\D/g, '')
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'wa_phone_id')) {
    next.whatsappPhoneId = String(patch.wa_phone_id || '').trim()
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'wa_token')) {
    next.hasWhatsAppToken = Boolean(String(patch.wa_token || '').trim())
  }

  if (patch.clear_wa_token) {
    next.hasWhatsAppToken = false
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'wa_template_name')) {
    next.whatsappTemplateName = String(patch.wa_template_name || '').trim()
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'wa_template_lang')) {
    next.whatsappTemplateLang = String(patch.wa_template_lang || '').trim()
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'wa_template_params')) {
    next.whatsappTemplateParams = String(patch.wa_template_params || '').trim()
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'google_webhook_key')) {
    next.hasGoogleWebhookKey = Boolean(String(patch.google_webhook_key || '').trim())
  }

  if (patch.clear_google_webhook_key) {
    next.hasGoogleWebhookKey = false
  }

  return next
}

async function mockIntegrationsApi(page, initialPayload = integrationPayload) {
  const patchRequests = []
  let currentPayload = clone(initialPayload)

  await page.route(`${API_ORIGIN}/**`, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())

    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: corsHeaders
      })
    }

    if (pathname === '/api/auth/me' && request.method() === 'GET') {
      return route.fulfill(jsonResponse(sessionPayload))
    }

    if (pathname === '/api/clients/current/integrations' && request.method() === 'GET') {
      return route.fulfill(jsonResponse(currentPayload))
    }

    if (pathname === '/api/clients/current/integrations' && request.method() === 'PATCH') {
      const patch = JSON.parse(request.postData() || '{}')
      patchRequests.push(patch)
      currentPayload = applyIntegrationPatch(currentPayload, patch)
      return route.fulfill(jsonResponse(currentPayload))
    }

    return route.fulfill(jsonResponse({ error: `Unexpected request: ${request.method()} ${pathname}` }, 500))
  })

  return {
    patchRequests
  }
}

function integrationCard(page, title) {
  return page.locator('.integration-card').filter({ hasText: title }).first()
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((token) => {
    window.localStorage.setItem('leadcrm.authToken', token)
  }, AUTH_TOKEN)
})

test('renders the active workspace integrations summary', async ({ page, baseURL }) => {
  const appOrigin = baseURL || 'http://127.0.0.1:4173'

  await mockIntegrationsApi(page)
  await page.goto('/integrations')

  await expect(page.getByRole('heading', { name: 'Integrations' })).toBeVisible()
  await expect(page.locator('.sidebar-client-name')).toHaveText('Acme Solar')
  await expect(page.locator('.sidebar-user')).toHaveText('Asha Rao')
  await expect(page.getByText('Public-ready')).toHaveCount(3)

  await expect(page.getByText(`${API_ORIGIN}/webhook/facebook`, { exact: true })).toBeVisible()
  await expect(page.getByText(`${API_ORIGIN}/webhook/whatsapp`, { exact: true })).toBeVisible()
  await expect(page.getByText(`${API_ORIGIN}/webhook/google/acme-solar`, { exact: true })).toBeVisible()

  await expect(page.getByLabel('Meta Page ID')).toHaveValue('123456789012345')
  await expect(page.getByLabel('Meta Form ID')).toHaveValue('987654321098765')
  await expect(page.getByLabel('Meta Access Token Override')).toHaveValue('')
  await expect(page.getByLabel('Business WhatsApp Number')).toHaveValue('919876543210')
  await expect(page.getByLabel('WhatsApp Phone Number ID')).toHaveValue('456789012345678')
  await expect(page.getByLabel('Auto Reply Template Name')).toHaveValue('hello_world')
  await expect(page.getByLabel('Template Language')).toHaveValue('en_US')
  await expect(page.getByLabel('Template Params')).toHaveValue('name,campaign,business_name')
  await expect(page.getByText(`${appOrigin}/lead-form/acme-solar`, { exact: true })).toBeVisible()
  await expect(
    page.getByText(`${appOrigin}/lead-form/acme-solar?utm_source=facebook&utm_campaign=your-campaign`, { exact: true })
  ).toBeVisible()
})

test('saves Meta workspace mapping and clears section feedback after a new edit', async ({ page }) => {
  const { patchRequests } = await mockIntegrationsApi(page)
  const metaCard = integrationCard(page, 'Meta Workspace Mapping')

  await page.goto('/integrations')
  await expect(page.getByLabel('Meta Page ID')).toHaveValue('123456789012345')

  await page.getByLabel('Meta Page ID').fill('111222333444555')
  await page.getByLabel('Meta Form ID').fill('555444333222111')
  await page.getByLabel('Meta Access Token Override').fill('meta-secret-override')
  await metaCard.getByRole('button', { name: 'Save Meta Settings' }).click()

  await expect.poll(() => patchRequests.at(-1)).toEqual({
    meta_page_id: '111222333444555',
    meta_form_id: '555444333222111',
    meta_access_token: 'meta-secret-override'
  })

  await expect(metaCard.getByText('Integration settings saved.')).toBeVisible()
  await expect(page.getByLabel('Meta Page ID')).toHaveValue('111222333444555')
  await expect(page.getByLabel('Meta Form ID')).toHaveValue('555444333222111')
  await expect(page.getByLabel('Meta Access Token Override')).toHaveValue('')

  await page.getByLabel('Meta Page ID').fill('111222333444000')
  await expect(metaCard.getByText('Integration settings saved.')).toHaveCount(0)
})

test('validates, saves, and clears the Google webhook key', async ({ page }) => {
  const { patchRequests } = await mockIntegrationsApi(page)
  const googleCard = integrationCard(page, 'Google Workspace Settings')

  await page.goto('/integrations')
  await expect(page.getByRole('heading', { name: 'Integrations' })).toBeVisible()

  await googleCard.getByRole('button', { name: 'Save Google Settings' }).click()
  await expect(googleCard.getByText('Enter a Google webhook key first.')).toBeVisible()
  await expect.poll(() => patchRequests.length).toBe(0)

  await page.getByLabel('Google Webhook Key').fill('shared-key-2026')
  await googleCard.getByRole('button', { name: 'Save Google Settings' }).click()

  await expect.poll(() => patchRequests.at(-1)).toEqual({
    google_webhook_key: 'shared-key-2026'
  })

  await expect(googleCard.getByText('Integration settings saved.')).toBeVisible()
  await expect(googleCard.getByRole('button', { name: 'Clear Saved Key' })).toBeVisible()

  await googleCard.getByRole('button', { name: 'Clear Saved Key' }).click()

  await expect.poll(() => patchRequests.at(-1)).toEqual({
    clear_google_webhook_key: true
  })

  await expect(googleCard.getByText('Saved Google webhook key cleared for this workspace.')).toBeVisible()
  await expect(googleCard.getByRole('button', { name: 'Clear Saved Key' })).toHaveCount(0)
  await expect(page.getByLabel('Google Webhook Key')).toHaveValue('')
})
