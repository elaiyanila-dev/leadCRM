import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import api from '../lib/api'

const STAGES = ['new', 'contacted', 'qualified', 'closed']
const LABELS = { new: 'New', contacted: 'Contacted', qualified: 'Qualified', closed: 'Closed' }
const SCORE_COLORS = { hot: '#EF4444', warm: '#F59E0B', cold: '#9CA3AF' }
const SOURCE_CLASS = { facebook: 'badge badge-facebook', google: 'badge badge-google', manual: 'badge badge-manual' }

export default function Pipeline() {
  const { activeClient } = useAuth()
  const qc = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ name: '', phone: '', email: '', source: 'manual' })

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['leads', activeClient?.id],
    queryFn: () => api.get('/api/leads?limit=100').then(r => r.data.data),
    enabled: !!activeClient?.id,
    retry: 1,
    refetchInterval: 5000
  })

  const addLead = useMutation({
    mutationFn: (body) => api.post('/api/leads', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['leads', activeClient?.id] })
      setShowAdd(false)
      setForm({ name: '', phone: '', email: '', source: 'manual' })
    }
  })

  const updateStage = useMutation({
    mutationFn: ({ id, stage }) => api.patch(`/api/leads/${id}`, { stage }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leads', activeClient?.id] })
  })

  const leads = data || []
  const byStage = STAGES.reduce((acc, s) => ({
    ...acc, [s]: leads.filter(l => l.stage === s)
  }), {})

  if (isLoading) return <div className="page empty-state">Loading pipeline...</div>
  if (isError) return <div className="page empty-state" style={{ color: '#991B1B' }}>Error: {error?.message}</div>

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Pipeline</h1>
          <p className="page-sub">{leads.length} total leads for {activeClient?.name || 'this workspace'}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}>+ Add Lead</button>
      </div>

      <div className="kanban-board">
        {STAGES.map(stage => (
          <div key={stage} className="kanban-col">
            <div className="kanban-col-header">
              <span className="kanban-col-title">{LABELS[stage]}</span>
              <span className="kanban-col-count">{byStage[stage].length}</span>
            </div>

            {byStage[stage].length === 0 && (
              <div className="kanban-empty">No leads</div>
            )}

            {byStage[stage].map(lead => (
              <div key={lead.id} className="lead-card">
                <div className="lead-card-name">
                  <div className="score-dot" style={{ background: SCORE_COLORS[lead.score] || '#9CA3AF' }} />
                  <span className="lead-name">{lead.name}</span>
                  <span className={`badge badge-${lead.score}`} style={{ marginLeft: 'auto', fontSize: 10 }}>
                    {lead.score}
                  </span>
                </div>
                <div className="lead-phone">{lead.phone}</div>
                {lead.score_reason && (
                  <div style={{ fontSize: 11, color: '#6B7280', fontStyle: 'italic', marginBottom: 8, paddingLeft: 16 }}>
                    {lead.score_reason}
                  </div>
                )}
                <div className="lead-card-footer">
                  <span className={SOURCE_CLASS[lead.source] || 'badge badge-manual'}>
                    {lead.source}
                  </span>
                  <select
                    className="stage-select"
                    value={lead.stage}
                    onChange={e => updateStage.mutate({ id: lead.id, stage: e.target.value })}>
                    {STAGES.map(s => <option key={s} value={s}>{LABELS[s]}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {showAdd && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowAdd(false)}>
          <div className="modal">
            <h2 className="modal-title">Add New Lead</h2>
            {[
              { label: 'Full Name *', key: 'name', placeholder: 'Rahul Mehta', type: 'text' },
              { label: 'Phone *', key: 'phone', placeholder: '+91 98765 43210', type: 'tel' },
              { label: 'Email', key: 'email', placeholder: 'rahul@example.com', type: 'email' },
            ].map(({ label, key, placeholder, type }) => (
              <div key={key} className="form-group">
                <label>{label}</label>
                <input
                  className="input"
                  type={type}
                  placeholder={placeholder}
                  value={form[key]}
                  onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
                />
              </div>
            ))}
            <div className="form-group">
              <label>Source</label>
              <select
                className="input"
                value={form.source}
                onChange={e => setForm(f => ({ ...f, source: e.target.value }))}>
                <option value="manual">Manual</option>
                <option value="facebook">Facebook Ads</option>
                <option value="google">Google Ads</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
              <button className="btn btn-ghost" onClick={() => setShowAdd(false)}>Cancel</button>
              <button
                className="btn btn-primary"
                onClick={() => form.name && form.phone && addLead.mutate(form)}
                disabled={!form.name || !form.phone || addLead.isPending}>
                {addLead.isPending ? 'Adding...' : 'Add Lead'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
