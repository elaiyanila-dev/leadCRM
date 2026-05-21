const STORAGE_KEY = 'leadcrm.authToken'

export function getStoredAuthToken() {
  if (typeof window === 'undefined') return ''
  return window.localStorage.getItem(STORAGE_KEY) || ''
}

export function setStoredAuthToken(token) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, String(token || ''))
}

export function clearStoredAuthToken() {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(STORAGE_KEY)
}
