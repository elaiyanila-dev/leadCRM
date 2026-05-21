import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { useAuth } from '../auth/AuthProvider'
import api from '../lib/api'

export default function Dashboard() {
  const { activeClient } = useAuth()

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', activeClient?.id],
    queryFn: () => api.get('/api/analytics').then(r => r.data),
    enabled: !!activeClient?.id
  })

  const { data: leads = [] } = useQuery({
    queryKey: ['leads-dash', activeClient?.id],
    queryFn: () => api.get('/api/leads?limit=5').then(r => r.data.data),
    enabled: !!activeClient?.id
  })

  const STAGE_COLORS = { new: '#3730A3', contacted: '#F59E0B', qualified: '#0F6E56', closed: '#6B7280' }

  const stageData = (data?.byStage || []).map(s => ({
    name: s.stage.charAt(0).toUpperCase() + s.stage.slice(1),
    leads: s.count
  }))

  const sourceData = (data?.bySource || []).map(s => ({
    name: s.source.charAt(0).toUpperCase() + s.source.slice(1),
    leads: s.count
  }))

  const metrics = [
    { label: 'Total Leads', value: data?.total || 0, sub: 'All time', color: '#0F6E56', bg: '#E1F5EE' },
    { label: 'Hot Leads', value: data?.hot || 0, sub: 'AI scored', color: '#EF4444', bg: '#FEE2E2' },
    { label: 'Messages Sent', value: data?.messages_sent || 0, sub: 'Via inbox', color: '#3730A3', bg: '#EEF2FF' },
    { label: 'Response Rate', value: `${data?.response_rate || 0}%`, sub: 'Lead replies', color: '#F59E0B', bg: '#FEF3C7' },
  ]

  if (isLoading) return <div className="page empty-state">Loading dashboard...</div>

  return (
    <div className="page">

      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-sub">Welcome back to {activeClient?.name || 'your workspace'}.</p>
        </div>
        <div style={{ fontSize: 13, color: '#6B7280', background: '#fff', border: '0.5px solid #E5E7EB', borderRadius: 6, padding: '6px 14px' }}>
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        </div>
      </div>

      {/* Metric cards */}
      <div className="metrics-grid">
        {metrics.map(({ label, value, sub, color }) => (
          <div key={label} className="metric-card" style={{ borderTop: `3px solid ${color}` }}>
            <div className="metric-label">{label}</div>
            <div className="metric-value" style={{ color }}>{value}</div>
            <div className="metric-sub">{sub}</div>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="charts-grid" style={{ marginBottom: 24 }}>

        {/* Leads by stage */}
        <div className="chart-card">
          <div className="chart-title">Leads by Stage</div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={stageData} barSize={36}>
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ fontSize: 13, borderRadius: 8, border: '0.5px solid #E5E7EB', boxShadow: '0 4px 16px rgba(0,0,0,0.1)' }}
                cursor={{ fill: '#F8FAFC' }}
              />
              <Bar dataKey="leads" fill="#0F6E56" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Leads by source */}
        <div className="chart-card">
          <div className="chart-title">Leads by Source</div>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={sourceData} barSize={36}>
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ fontSize: 13, borderRadius: 8, border: '0.5px solid #E5E7EB', boxShadow: '0 4px 16px rgba(0,0,0,0.1)' }}
                cursor={{ fill: '#F8FAFC' }}
              />
              <Bar dataKey="leads" fill="#3730A3" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>

        {/* Recent leads */}
        <div className="chart-card">
          <div className="chart-title">Recent Leads</div>
          {leads.length === 0 && <div className="empty-state" style={{ padding: 20 }}>No leads yet</div>}
          {leads.map(lead => (
            <div key={lead.id} style={{
              display: 'flex', alignItems: 'center', gap: 12,
              padding: '10px 0', borderBottom: '0.5px solid #F3F4F6'
            }}>
              <div className="avatar">{lead.name[0].toUpperCase()}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: '#111827' }}>{lead.name}</div>
                <div style={{ fontSize: 12, color: '#6B7280' }}>{lead.phone}</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span className={`badge badge-${lead.score}`}>{lead.score}</span>
                <span style={{ fontSize: 11, color: '#9CA3AF' }}>{lead.stage}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Quick stats */}
        <div className="chart-card">
          <div className="chart-title">Pipeline Summary</div>
          {(data?.byStage || []).map(({ stage, count }) => {
            const total = data?.total || 1
            const pct = Math.round((count / total) * 100)
            const color = STAGE_COLORS[stage] || '#9CA3AF'
            return (
              <div key={stage} style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                  <span style={{ fontSize: 13, color: '#374151', textTransform: 'capitalize', fontWeight: 500 }}>{stage}</span>
                  <span style={{ fontSize: 13, color: '#6B7280' }}>{count} leads · {pct}%</span>
                </div>
                <div style={{ height: 8, background: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 4, transition: 'width 0.6s ease' }} />
                </div>
              </div>
            )
          })}

          <div style={{ marginTop: 20, paddingTop: 16, borderTop: '0.5px solid #F3F4F6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 13, color: '#6B7280' }}>Messages sent</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{data?.messages_sent || 0}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 13, color: '#6B7280' }}>Replies received</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{data?.messages_in || 0}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, color: '#6B7280' }}>Response rate</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#0F6E56' }}>{data?.response_rate || 0}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
