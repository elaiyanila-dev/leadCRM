const META_CODE_HINTS = {
  131031: 'WhatsApp Business Account is restricted by Meta — sender cannot deliver. Resolve the restriction in Business Manager.',
  131030: 'Recipient number is not on the test allow-list. Add it in WhatsApp Manager or move to a production phone number.',
  131026: 'WhatsApp could not deliver the message to this number (recipient may not be on WhatsApp).',
  131047: 'The 24-hour customer window has expired. Outside that window only approved template messages can be sent.',
  131051: 'Unsupported message type for this conversation.',
  131056: 'Sending too many messages to this number right now. Try again later.',
  131008: 'A required parameter is missing from the message.',
  100: 'The configured WhatsApp Phone Number ID or access token does not match in Meta. Check Integrations and confirm the saved override is the real Phone Number ID from WhatsApp Manager.',
  368: 'WhatsApp number temporarily blocked due to user reports.'
}

const FALLBACK_FAILED_HINT = 'WhatsApp send failed. This is usually because the WhatsApp Business Account is restricted or the recipient number is not allowlisted on the sender.'

function extractMetaCode(rawError) {
  if (!rawError) return null
  const match = String(rawError).match(/Meta\s+(\d+)/i)
  return match ? Number(match[1]) : null
}

export function getWhatsAppFailureExplanation(rawError) {
  const code = extractMetaCode(rawError)
  if (code && META_CODE_HINTS[code]) {
    return META_CODE_HINTS[code]
  }
  return FALLBACK_FAILED_HINT
}

export function getWhatsAppPendingHint() {
  return 'Sending to WhatsApp. This will become "delivered" once Meta confirms — or "not delivered" if it fails.'
}
