import { useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../lib/api'
import { getApiErrorMessage } from '../lib/api-error'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setIsSubmitting(true)
    setError('')

    try {
      await api.post('/api/auth/password-reset/request', { email })
      setSubmitted(true)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not send reset email right now.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-shell auth-shell--single">
      <section className="auth-panel auth-panel-form">
        <div className="auth-card">
          <div className="auth-card-copy">
            <h2>{submitted ? 'Check your inbox' : 'Forgot password?'}</h2>
            <p>
              {submitted
                ? `If an account exists for ${email}, we've sent a password reset link. It's valid for 30 minutes.`
                : 'Enter the email tied to your workspace and we’ll send you a link to set a new password.'}
            </p>
          </div>

          {!submitted && (
            <form className="auth-form" onSubmit={handleSubmit} autoComplete="on">
              <div className="form-group">
                <label htmlFor="forgot-email">Email</label>
                <input
                  id="forgot-email"
                  name="email"
                  className="input"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="owner@company.com"
                  required
                />
              </div>

              {error && <div className="auth-error">{error}</div>}

              <button className="btn btn-primary auth-submit" type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Sending...' : 'Send reset link'}
              </button>
            </form>
          )}

          <div style={{ marginTop: 18, textAlign: 'center', fontSize: 14 }}>
            <Link to="/auth" style={{ color: 'var(--primary)', fontWeight: 600 }}>
              ← Back to log in
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
