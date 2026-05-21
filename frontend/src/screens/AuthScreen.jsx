import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { getApiErrorMessage } from '../lib/api-error'

function slugifyValue(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export default function AuthScreen() {
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated, isLoading, login, signup } = useAuth()

  const [mode, setMode] = useState('login')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [loginForm, setLoginForm] = useState({ email: '', password: '' })
  const [signupForm, setSignupForm] = useState({
    full_name: '',
    business_name: '',
    form_slug: '',
    wa_business_number: '',
    email: '',
    password: ''
  })

  const nextPath = location.state?.from || '/dashboard'
  const slugPreview = slugifyValue(signupForm.form_slug || signupForm.business_name || 'your-business')

  if (!isLoading && isAuthenticated) {
    return <Navigate to={nextPath} replace />
  }

  async function handleLogin(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')

    try {
      await login(loginForm)
      navigate(nextPath, { replace: true })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not log in right now.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleSignup(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')

    try {
      await signup(signupForm)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not create your workspace right now.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-panel auth-panel-brand">
        <div className="auth-brand-badge">LeadCRM</div>
        <h1 className="auth-brand-title">Give every new client their own CRM workspace.</h1>
        <p className="auth-brand-copy">
          Each signup creates a client account, a public form slug, and a private workspace for leads, inbox, and analytics.
        </p>

        <div className="auth-feature-list">
          <div className="auth-feature-card">
            <div className="auth-feature-label">Public lead link</div>
            <div className="auth-feature-value">/lead-form/{slugPreview}</div>
          </div>
          <div className="auth-feature-card">
            <div className="auth-feature-label">Client onboarding</div>
            <div className="auth-feature-value">Automatic workspace creation on signup</div>
          </div>
          <div className="auth-feature-card">
            <div className="auth-feature-label">Handover ready</div>
            <div className="auth-feature-value">Clients log in to their own data, not yours</div>
          </div>
        </div>
      </section>

      <section className="auth-panel auth-panel-form">
        <div className="auth-card">
          <div className="auth-mode-toggle">
            <button
              type="button"
              className={`auth-mode-button ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login')
                setError('')
              }}
            >
              Log In
            </button>
            <button
              type="button"
              className={`auth-mode-button ${mode === 'signup' ? 'active' : ''}`}
              onClick={() => {
                setMode('signup')
                setError('')
              }}
            >
              Create Workspace
            </button>
          </div>

          <div className="auth-card-copy">
            <h2>{mode === 'login' ? 'Welcome back' : 'Create a client workspace'}</h2>
            <p>
              {mode === 'login'
                ? 'Log in to manage your leads and conversations.'
                : 'This will create the client account, public form slug, and owner login in one step.'}
            </p>
          </div>

          {mode === 'login' ? (
            <form className="auth-form" onSubmit={handleLogin} autoComplete="on">
              <div className="form-group">
                <label htmlFor="login-email">Email</label>
                <input
                  id="login-email"
                  name="email"
                  className="input"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  value={loginForm.email}
                  onChange={(event) => setLoginForm((current) => ({ ...current, email: event.target.value }))}
                  placeholder="owner@company.com"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="login-password">Password</label>
                <input
                  id="login-password"
                  name="password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={loginForm.password}
                  onChange={(event) => setLoginForm((current) => ({ ...current, password: event.target.value }))}
                  placeholder="Enter your password"
                  required
                />
              </div>

              {error && <div className="auth-error">{error}</div>}

              <button className="btn btn-primary auth-submit" type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Logging in...' : 'Log In'}
              </button>

              <div style={{ textAlign: 'center', fontSize: 13, marginTop: 4 }}>
                <Link to="/forgot-password" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  Forgot password?
                </Link>
              </div>
            </form>
          ) : (
            <form className="auth-form" onSubmit={handleSignup} autoComplete="on">
              <div className="auth-grid">
                <div className="form-group">
                  <label htmlFor="signup-full-name">Your name</label>
                  <input
                    id="signup-full-name"
                    name="full_name"
                    className="input"
                    autoComplete="name"
                    value={signupForm.full_name}
                    onChange={(event) => setSignupForm((current) => ({ ...current, full_name: event.target.value }))}
                    placeholder="Rahul Mehta"
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="signup-business-name">Business name</label>
                  <input
                    id="signup-business-name"
                    name="business_name"
                    className="input"
                    autoComplete="organization"
                    value={signupForm.business_name}
                    onChange={(event) => setSignupForm((current) => ({ ...current, business_name: event.target.value }))}
                    placeholder="LokoAPI"
                    required
                  />
                </div>
              </div>

              <div className="auth-grid">
                <div className="form-group">
                  <label htmlFor="signup-form-slug">Preferred form slug</label>
                  <input
                    id="signup-form-slug"
                    name="form_slug"
                    className="input"
                    autoComplete="off"
                    value={signupForm.form_slug}
                    onChange={(event) => setSignupForm((current) => ({ ...current, form_slug: event.target.value }))}
                    placeholder="lokoapi"
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="signup-wa-number">WhatsApp number</label>
                  <input
                    id="signup-wa-number"
                    name="wa_business_number"
                    className="input"
                    type="tel"
                    autoComplete="tel"
                    value={signupForm.wa_business_number}
                    onChange={(event) => setSignupForm((current) => ({ ...current, wa_business_number: event.target.value }))}
                    placeholder="+91 98765 43210"
                  />
                </div>
              </div>

              <div className="auth-slug-preview">Public form: /lead-form/{slugPreview}</div>

              <div className="form-group">
                <label htmlFor="signup-email">Work email</label>
                <input
                  id="signup-email"
                  name="email"
                  className="input"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={signupForm.email}
                  onChange={(event) => setSignupForm((current) => ({ ...current, email: event.target.value }))}
                  placeholder="owner@company.com"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="signup-password">Password</label>
                <input
                  id="signup-password"
                  name="password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={signupForm.password}
                  onChange={(event) => setSignupForm((current) => ({ ...current, password: event.target.value }))}
                  placeholder="Minimum 8 characters"
                  required
                />
              </div>

              {error && <div className="auth-error">{error}</div>}

              <button className="btn btn-primary auth-submit" type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Creating workspace...' : 'Create Workspace'}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  )
}
