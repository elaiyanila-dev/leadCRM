import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import api from '../lib/api'
import { getWhatsAppFailureExplanation, getWhatsAppPendingHint } from '../lib/whatsapp-error'

const SCORE_COLORS = { hot: '#EF4444', warm: '#F59E0B', cold: '#9CA3AF' }

const seenStorageKey = (clientId) => `inbox.lastSeen.${clientId || 'none'}`
const readSeenMap = (clientId) => {
  try { return JSON.parse(localStorage.getItem(seenStorageKey(clientId)) || '{}') } catch { return {} }
}
const writeSeenMap = (clientId, map) => {
  try { localStorage.setItem(seenStorageKey(clientId), JSON.stringify(map)) } catch {}
}

export default function Inbox() {
  const { activeClient } = useAuth()
  const [selectedLead, setSelectedLead] = useState(null)
  const [message, setMessage] = useState('')
  const [seenMap, setSeenMap] = useState({})
  const qc = useQueryClient()

  useEffect(() => {
    setSelectedLead(null)
    setMessage('')
    setSeenMap(readSeenMap(activeClient?.id))
  }, [activeClient?.id])

  const markSeen = (leadId, ts) => {
    setSeenMap(prev => {
      const next = { ...prev, [leadId]: ts || new Date().toISOString() }
      writeSeenMap(activeClient?.id, next)
      return next
    })
  }

  const { data: conversations = [] } = useQuery({
    queryKey: ['messages-inbox', activeClient?.id],
    queryFn: () => api.get('/api/messages/inbox').then(r => r.data),
    enabled: !!activeClient?.id,
    refetchInterval: activeClient?.id ? 5000 : false
  })

  const { data: messages = [] } = useQuery({
    queryKey: ['messages', activeClient?.id, selectedLead?.id],
    queryFn: () => api.get(`/api/messages?lead_id=${selectedLead.id}`).then(r => r.data),
    enabled: !!selectedLead,
    refetchInterval: selectedLead?.id ? 5000 : false
  })

  const lastMessage = messages.length ? messages[messages.length - 1] : null
  const lastIsInbound = lastMessage?.direction === 'in'

  useEffect(() => {
    if (selectedLead?.id && lastMessage?.created_at) {
      markSeen(selectedLead.id, lastMessage.created_at)
    }
  }, [selectedLead?.id, lastMessage?.id, lastMessage?.created_at])

  const { data: suggestion, refetch: refetchSuggestion } = useQuery({
    queryKey: ['suggest', activeClient?.id, selectedLead?.id, lastMessage?.id],
    queryFn: () => api.get(`/api/messages/suggest?lead_id=${selectedLead.id}`).then(r => r.data.suggestion),
    enabled: !!selectedLead && lastIsInbound
  })

  const sendMsg = useMutation({
    mutationFn: (body) => api.post('/api/messages/send', { lead_id: selectedLead.id, body, agent_name: 'Agent' }),
    onSuccess: () => {
      setMessage('')
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['messages', activeClient?.id, selectedLead?.id] })
      qc.invalidateQueries({ queryKey: ['suggest', activeClient?.id, selectedLead?.id] })
      qc.invalidateQueries({ queryKey: ['messages-inbox', activeClient?.id] })
    }
  })

  const sendTemplate = useMutation({
    mutationFn: () => api.post('/api/messages/send-template', { lead_id: selectedLead.id, agent_name: 'Agent' }),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['messages', activeClient?.id, selectedLead?.id] })
      qc.invalidateQueries({ queryKey: ['messages-inbox', activeClient?.id] })
    }
  })

  const sendError = sendMsg.error?.response?.data?.error || sendMsg.error?.message || ''
  const sendStatus = sendMsg.error?.response?.status
  const showTemplateFallback = sendStatus === 422

  return (
    <div className="inbox-shell">
      {/* Lead list */}
      <div className="inbox-list">
        <div className="inbox-list-header">
          <div style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>Conversations</div>
          <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>{conversations.length} conversations</div>
        </div>
        {conversations.length === 0 && <div className="empty-state">No conversations yet</div>}
        {conversations.map(convo => {
          const lead = convo.leads
          if (!lead) return null
          const preview = convo.body ? (convo.direction === 'out' ? `You: ${convo.body}` : convo.body) : lead.phone
          const time = convo.created_at ? new Date(convo.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''
          const seenAt = seenMap[lead.id]
          const isUnread = convo.direction === 'in' && (!seenAt || convo.created_at > seenAt)
          return (
            <div
              key={lead.id}
              className={`inbox-item ${selectedLead?.id === lead.id ? 'active' : ''}`}
              onClick={() => { setSelectedLead(lead); markSeen(lead.id, convo.created_at) }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: SCORE_COLORS[lead.score] || '#9CA3AF', flexShrink: 0 }} />
                <span className="inbox-item-name" style={{ fontWeight: isUnread ? 700 : 500 }}>{lead.name}</span>
                {isUnread && <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#2563EB', flexShrink: 0 }} />}
                <span style={{ marginLeft: 'auto', fontSize: 10, color: isUnread ? '#2563EB' : '#9CA3AF', fontWeight: isUnread ? 600 : 400 }}>{time}</span>
              </div>
              <div className="inbox-item-preview" style={{ paddingLeft: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: isUnread ? '#111827' : '#6B7280', fontWeight: isUnread ? 500 : 400 }}>{preview}</div>
            </div>
          )
        })}
      </div>

      {/* Chat window */}
      {!selectedLead ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9CA3AF', fontSize: 14, background: '#F8FAFC' }}>
          ← Select a lead to view conversation
        </div>
      ) : (
        <div className="chat-window">
          <div className="chat-header">
            <div className="avatar avatar-lg">{selectedLead.name[0].toUpperCase()}</div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>{selectedLead.name}</div>
              <div style={{ fontSize: 11, color: '#6B7280' }}>
                {selectedLead.phone} · {selectedLead.stage} ·
                <span style={{ color: SCORE_COLORS[selectedLead.score], fontWeight: 500 }}> {selectedLead.score}</span>
              </div>
            </div>
          </div>

          <div className="chat-messages">
            {messages.length === 0 && <div className="empty-state" style={{ marginTop: 40 }}>No messages yet — send the first one!</div>}
            {messages.map(msg => {
              const statusClass = msg.direction === 'out' && (msg.whatsapp_status === 'failed' || msg.whatsapp_status === 'pending')
                ? msg.whatsapp_status
                : ''
              return (
                <div key={msg.id} style={{ display: 'flex', flexDirection: 'column' }}>
                  <div className={`msg-bubble ${msg.direction === 'out' ? 'out' : 'in'} ${statusClass}`}>
                    {msg.body}
                    <div className="msg-time" style={{ textAlign: msg.direction === 'out' ? 'right' : 'left' }}>
                      {statusClass && (
                        <span
                          className={`msg-status-pill ${statusClass}`}
                          title={
                            statusClass === 'failed'
                              ? getWhatsAppFailureExplanation(msg.whatsapp_error)
                              : getWhatsAppPendingHint()
                          }
                          style={{ cursor: 'help' }}
                        >
                          {statusClass === 'failed' ? '⚠ not delivered' : 'sending…'}
                        </span>
                      )}
                      {msg.auto_sent ? '🤖 Auto-sent' : msg.agent_name}
                      {' · '}
                      {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                    {msg.direction === 'out' && statusClass === 'failed' && (
                      <div style={{ marginTop: 6, fontSize: 11, color: '#991B1B', lineHeight: 1.4 }}>
                        {msg.whatsapp_error || 'Send failed.'}
                        <div style={{ marginTop: 2, color: '#7F1D1D', fontStyle: 'italic' }}>
                          {getWhatsAppFailureExplanation(msg.whatsapp_error)}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {suggestion && (
            <div className="ai-bar">
              <div className="ai-bar-label">✦ AI Suggestion</div>
              <div className="ai-bar-text">{suggestion}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-primary btn-sm" onClick={() => sendMsg.mutate(suggestion)}>Send this</button>
                <button className="btn btn-ghost btn-sm" onClick={() => refetchSuggestion()}>Try another</button>
              </div>
            </div>
          )}

          {sendError && (
            <div style={{ margin: '0 16px 8px', fontSize: 12, color: '#991B1B', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '10px 12px' }}>
              <div>{sendError}</div>
              {showTemplateFallback && (
                <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ color: '#6B7280' }}>The 24-hour reply window is closed. Send an approved template instead:</span>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => sendTemplate.mutate()}
                    disabled={sendTemplate.isPending}>
                    {sendTemplate.isPending ? 'Sending…' : 'Send template'}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="chat-input-bar">
            <textarea
              className="chat-textarea"
              value={message}
              onChange={e => setMessage(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && message.trim()) sendMsg.mutate(message) }}
              placeholder="Type a message... (Ctrl+Enter to send)"
              rows={1}
            />
            <button
              className="btn btn-primary"
              onClick={() => message.trim() && sendMsg.mutate(message)}
              disabled={!message.trim() || sendMsg.isPending}>
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
