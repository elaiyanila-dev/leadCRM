import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

const nav = [
  { to: '/dashboard', label: 'Dashboard', icon: '⊞' },
  { to: '/pipeline',  label: 'Pipeline',  icon: '▦' },
  { to: '/contacts',  label: 'Contacts',  icon: '◉' },
  { to: '/inbox',     label: 'Inbox',     icon: '✉' },
  { to: '/analytics', label: 'Analytics', icon: '▲' },
  { to: '/integrations', label: 'Integrations', icon: '◎' },
  { to: '/billing',      label: 'Billing',      icon: '₹' },
]

export default function Layout() {
  const { activeClient, memberships, logout, switchClient, user } = useAuth()
  const [isSwitching, setIsSwitching] = useState(false)
  const publicFormUrl = activeClient?.formSlug && typeof window !== 'undefined'
    ? `${window.location.origin}/lead-form/${activeClient.formSlug}`
    : ''

  async function handleClientChange(event) {
    const nextClientId = event.target.value
    if (!nextClientId || nextClientId === activeClient?.id) return

    setIsSwitching(true)
    try {
      await switchClient(nextClientId)
    } finally {
      setIsSwitching(false)
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="sidebar-logo-name">LeadCRM</div>
          <div className="sidebar-logo-status">Live</div>
        </div>
        <nav className="sidebar-nav">
          {nav.map(({ to, label, icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <span className="nav-link-icon">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-client">
          <div className="sidebar-client-label">Active client</div>
          <div className="sidebar-client-name">{activeClient?.name || 'Workspace'}</div>
          {memberships.length > 1 && (
            <select
              className="sidebar-select"
              value={activeClient?.id || ''}
              onChange={handleClientChange}
              disabled={isSwitching}
            >
              {memberships.map((membership) => (
                <option key={membership.client.id} value={membership.client.id}>
                  {membership.client.name}
                </option>
              ))}
            </select>
          )}
          {activeClient?.formSlug && (
            <a className="sidebar-client-link" href={publicFormUrl} target="_blank" rel="noreferrer">
              Open public form
            </a>
          )}
          <div className="sidebar-user">{user?.fullName || user?.email}</div>
          <button className="btn btn-ghost sidebar-logout" onClick={logout}>
            Log out
          </button>
        </div>
      </aside>
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  )
}
