import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import api from '../lib/api'
import { clearStoredAuthToken, getStoredAuthToken, setStoredAuthToken } from '../lib/session'

const AuthContext = createContext(null)

const EMPTY_SESSION = {
  user: null,
  activeClient: null,
  memberships: []
}

function normalizeSessionPayload(data = {}) {
  return {
    user: data.user || null,
    activeClient: data.activeClient || null,
    memberships: Array.isArray(data.memberships) ? data.memberships : []
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(EMPTY_SESSION)
  const [isLoading, setIsLoading] = useState(true)

  const hydrateSession = useCallback(async () => {
    const token = getStoredAuthToken()
    if (!token) {
      setSession(EMPTY_SESSION)
      setIsLoading(false)
      return
    }

    try {
      const { data } = await api.get('/api/auth/me')
      setSession(normalizeSessionPayload(data))
    } catch (_error) {
      clearStoredAuthToken()
      setSession(EMPTY_SESSION)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    hydrateSession()
  }, [hydrateSession])

  useEffect(() => {
    function handleFocus() {
      if (getStoredAuthToken()) hydrateSession()
    }
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [hydrateSession])

  async function login(payload) {
    const { data } = await api.post('/api/auth/login', payload)
    if (data.token) setStoredAuthToken(data.token)
    setSession(normalizeSessionPayload(data))
    return data
  }

  async function signup(payload) {
    const { data } = await api.post('/api/auth/signup', payload)
    if (data.token) setStoredAuthToken(data.token)
    setSession(normalizeSessionPayload(data))
    return data
  }

  async function refreshSession() {
    const token = getStoredAuthToken()
    if (!token) {
      setSession(EMPTY_SESSION)
      return null
    }

    const { data } = await api.get('/api/auth/me')
    setSession(normalizeSessionPayload(data))
    return data
  }

  async function switchClient(clientId) {
    const { data } = await api.post('/api/auth/switch-client', { client_id: clientId })
    setSession(normalizeSessionPayload(data))
    return data
  }

  async function logout() {
    try {
      await api.post('/api/auth/logout')
    } catch (_error) {
      // Best effort logout. We still clear the local session below.
    }

    clearStoredAuthToken()
    setSession(EMPTY_SESSION)
  }

  return (
    <AuthContext.Provider
      value={{
        ...session,
        isAuthenticated: !!session.user,
        isLoading,
        login,
        logout,
        refreshSession,
        signup,
        switchClient
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
