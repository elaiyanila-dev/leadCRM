import api from './api'

function normalizeMessage(value) {
  const text = String(value || '').trim()
  return text || ''
}

function getApiTarget(error) {
  return normalizeMessage(error?.config?.baseURL || api.defaults.baseURL || 'the backend API')
}

export function getApiErrorMessage(error, fallbackMessage) {
  const responseMessage = normalizeMessage(error?.response?.data?.error)
  if (responseMessage) return responseMessage

  if (error?.code === 'ERR_NETWORK') {
    return `Cannot reach the backend at ${getApiTarget(error)}. Start the API server and try again.`
  }

  if (error?.response?.status >= 500) {
    return 'The server hit an unexpected error. Check the backend logs and try again.'
  }

  return fallbackMessage
}
