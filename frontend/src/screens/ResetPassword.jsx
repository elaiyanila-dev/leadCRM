import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import api from '../lib/api'
import { getApiErrorMessage } from '../lib/api-error'

export default function ResetPassword() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const token = searchParams.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  if (!token) {
    return (
      <div className="auth-shell auth-shell--single">
        <section className="auth-panel auth-panel-form">
          <div className="auth-card">
            <div className="auth-card-copy">
              <h2>Reset link missing</h2>
              <p>This page needs to be opened from the link in your reset email.</p>
            </div>
            <div style={{ marginTop: 18, textAlign: 'center', fontSize: 14 }}>
              <Link to="/forgot-password" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                Request a new reset link
              </Link>
            </div>
          </div>
        </section>
      </div>
    )
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      await api.post('/api/auth/password-reset/confirm', { token, password })
      setDone(true)
      setTimeout(() => navigate('/auth', { replace: true }), 2500)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not reset password right now.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-shell auth-shell--single">
      <section className="auth-panel auth-panel-form">
        <div className="auth-card">
          <div className="auth-card-copy">
            <h2>{done ? 'Password updated' : 'Choose a new password'}</h2>
            <p>
              {done
                ? 'You can log in with your new password. Redirecting…'
                : 'At least 8 characters, with one letter and one number.'}
            </p>
          </div>

          {!done && (
            <form className="auth-form" onSubmit={handleSubmit} autoComplete="off">
              <div className="form-group">
                <label htmlFor="reset-password">New password</label>
                <input
                  id="reset-password"
                  name="password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="reset-password-confirm">Confirm new password</label>
                <input
                  id="reset-password-confirm"
                  name="confirm_password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter password"
                  required
                />
              </div>

              {error && <div className="auth-error">{error}</div>}

              <button className="btn btn-primary auth-submit" type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Updating...' : 'Update password'}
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
