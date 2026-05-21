import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import api from '../lib/api'

const STAGES = ['new', 'contacted', 'qualified', 'closed']

export default function Contacts() {
  const { activeClient } = useAuth()
  const [search, setSearch] = useState('')
  const [filterStage, setFilterStage] = useState('')
  const [filterScore, setFilterScore] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ name: '', phone: '', email: '', source: 'manual' })
  const qc = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['contacts', activeClient?.id, search, filterStage, filterScore],
    queryFn: () => {
      let url = '/api/leads?limit=100'
      if (search) url += `&search=${encodeURIComponent(search)}`
      if (filterStage) url += `&stage=${filterStage}`
      if (filterScore) url += `&score=${filterScore}`
      return api.get(url).then(r => r.data)
    },
    enabled: !!activeClient?.id
  })

  const addLead = useMutation({
    mutationFn: (body) => api.post('/api/leads', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contacts', activeClient?.id] })
      setShowAdd(false)
      setForm({ name: '', phone: '', email: '', source: 'manual' })
    }
  })

  const updateStage = useMutation({
    mutationFn: ({ id, stage }) => api.patch(`/api/leads/${id}`, { stage }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contacts', activeClient?.id] })
  })

  const deleteLead = useMutation({
    mutationFn: (id) => api.delete(`/api/leads/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contacts', activeClient?.id] })
  })

  const leads = data?.data || []
  const total = data?.total || 0

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Contacts</h1>
          <p className="page-sub">{total} total leads for {activeClient?.name || 'this workspace'}</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowAdd(true)}>+ Add Lead</button>
      </div>

      <div className="filters">
        <input className="input" placeholder="Search by name..." value={search} onChange={e => setSearch(e.target.value)} />
        <select className="input" value={filterStage} onChange={e => setFilterStage(e.target.value)} style={{ width: 'auto' }}>
          <option value="">All stages</option>
          {STAGES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
        </select>
        <select className="input" value={filterScore} onChange={e => setFilterScore(e.target.value)} style={{ width: 'auto' }}>
          <option value="">All scores</option>
          <option value="hot">Hot</option>
          <option value="warm">Warm</option>
          <option value="cold">Cold</option>
        </select>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {['Name', 'Phone', 'Email', 'Source', 'Score', 'Stage', 'Added', 'Actions'].map(h => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={8} className="empty-state">Loading...</td></tr>}
            {!isLoading && leads.length === 0 && <tr><td colSpan={8} className="empty-state">No leads found</td></tr>}
            {leads.map(lead => (
              <tr key={lead.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="avatar">{lead.name[0].toUpperCase()}</div>
                    <span style={{ fontWeight: 500 }}>{lead.name}</span>
                  </div>
                </td>
                <td style={{ color: '#6B7280' }}>{lead.phone}</td>
                <td style={{ color: '#6B7280' }}>{lead.email || '—'}</td>
                <td><span className={`badge badge-${lead.source}`}>{lead.source}</span></td>
                <td><span className={`badge badge-${lead.score}`}>{lead.score}</span></td>
                <td>
                  <select className="stage-select" value={lead.stage} onChange={e => updateStage.mutate({ id: lead.id, stage: e.target.value })}>
                    {STAGES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                  </select>
                </td>
                <td style={{ color: '#9CA3AF', fontSize: 12 }}>{new Date(lead.created_at).toLocaleDateString()}</td>
                <td>
                  <button className="btn btn-danger btn-sm" onClick={() => window.confirm(`Delete ${lead.name}?`) && deleteLead.mutate(lead.id)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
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
                <input className="input" type={type} placeholder={placeholder} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />
              </div>
            ))}
            <div className="form-group">
              <label>Source</label>
              <select className="input" value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value }))}>
                <option value="manual">Manual</option>
                <option value="facebook">Facebook Ads</option>
                <option value="google">Google Ads</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
              <button className="btn btn-ghost" onClick={() => setShowAdd(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={() => form.name && form.phone && addLead.mutate(form)} disabled={!form.name || !form.phone || addLead.isPending}>
                {addLead.isPending ? 'Adding...' : 'Add Lead'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
