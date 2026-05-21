import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { useAuth } from '../auth/AuthProvider'
import api from '../lib/api'

const COLORS = ['#0F6E56', '#3730A3', '#F59E0B', '#EF4444']

export default function Analytics() {
  const { activeClient } = useAuth()

  const { data, isLoading } = useQuery({
    queryKey: ['analytics', activeClient?.id],
    queryFn: () => api.get('/api/analytics').then(r => r.data),
    enabled: !!activeClient?.id
  })

  if (isLoading) return <div style={{ padding: 24, color: '#6B7280' }}>Loading analytics...</div>
  if (!data) return null

  const stageData = (data.byStage || []).map(s => ({ name: s.stage.charAt(0).toUpperCase() + s.stage.slice(1), value: s.count }))
  const sourceData = (data.bySource || []).map(s => ({ name: s.source.charAt(0).toUpperCase() + s.source.slice(1), value: s.count }))

  const metrics = [
    { label: 'Total Leads', value: data.total || 0, color: '#0F6E56', bg: '#E1F5EE' },
    { label: 'Hot Leads', value: data.hot || 0, color: '#EF4444', bg: '#FEE2E2' },
    { label: 'Messages Sent', value: data.messages_sent || 0, color: '#3730A3', bg: '#EEF2FF' },
    { label: 'Response Rate', value: `${data.response_rate || 0}%`, color: '#F59E0B', bg: '#FEF3C7' },
  ]

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#111827' }}>Analytics</h1>
        <p style={{ fontSize: 13, color: '#6B7280', marginTop: 4 }}>
          {activeClient?.name || 'Workspace'} performance overview
        </p>
      </div>

      {/* Metric cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 24 }}>
        {metrics.map(({ label, value, color }) => (
          <div key={label} style={{ background: '#fff', border: '0.5px solid #E5E7EB', borderRadius: 8, padding: '16px' }}>
            <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>{label}</div>
            <div style={{ fontSize: 28, fontWeight: 600, color }}>{value}</div>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>

        {/* Leads by stage */}
        <div style={{ background: '#fff', border: '0.5px solid #E5E7EB', borderRadius: 8, padding: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: '#111827', marginBottom: 16 }}>Leads by Stage</h3>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={stageData}>
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6B7280' }} />
              <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '0.5px solid #E5E7EB' }} />
              <Bar dataKey="value" fill="#0F6E56" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Leads by source */}
        <div style={{ background: '#fff', border: '0.5px solid #E5E7EB', borderRadius: 8, padding: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: '#111827', marginBottom: 16 }}>Leads by Source</h3>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={sourceData} cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
                {sourceData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '0.5px solid #E5E7EB' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Messages stats */}
        <div style={{ background: '#fff', border: '0.5px solid #E5E7EB', borderRadius: 8, padding: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: '#111827', marginBottom: 16 }}>Message Activity</h3>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={[
              { name: 'Sent', value: data.messages_sent || 0 },
              { name: 'Received', value: data.messages_in || 0 },
            ]}>
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6B7280' }} />
              <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, border: '0.5px solid #E5E7EB' }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                <Cell fill="#0F6E56" />
                <Cell fill="#3730A3" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Summary card */}
        <div style={{ background: '#fff', border: '0.5px solid #E5E7EB', borderRadius: 8, padding: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: '#111827', marginBottom: 16 }}>Summary</h3>
          {[
            { label: 'Total leads', value: data.total || 0 },
            { label: 'Hot leads', value: data.hot || 0 },
            { label: 'Messages sent', value: data.messages_sent || 0 },
            { label: 'Replies received', value: data.messages_in || 0 },
            { label: 'Response rate', value: `${data.response_rate || 0}%` },
          ].map(({ label, value }) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '0.5px solid #F3F4F6' }}>
              <span style={{ fontSize: 13, color: '#6B7280' }}>{label}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
