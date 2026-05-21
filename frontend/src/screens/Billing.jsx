import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import api from '../lib/api'
import { getApiErrorMessage } from '../lib/api-error'

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true)
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export default function Billing() {
  const { activeClient, user } = useAuth()
  const queryClient = useQueryClient()
  const [flash, setFlash] = useState('')
  const [checkoutBusy, setCheckoutBusy] = useState(false)

  const { data: plansData } = useQuery({
    queryKey: ['billing-plans'],
    queryFn: () => api.get('/api/billing/plans').then((r) => r.data)
  })

  const { data: currentData, isLoading } = useQuery({
    queryKey: ['billing-current', activeClient?.id],
    queryFn: () => api.get('/api/billing/current').then((r) => r.data),
    enabled: !!activeClient?.id
  })

  const createOrderMutation = useMutation({
    mutationFn: (planKey) => api.post('/api/billing/orders', { plan_key: planKey }).then((r) => r.data)
  })

  const confirmMutation = useMutation({
    mutationFn: ({ orderId, payload }) => api.post(`/api/billing/orders/${orderId}/confirm`, payload).then((r) => r.data),
    onSuccess: () => {
      setFlash('Subscription activated — thanks!')
      queryClient.invalidateQueries({ queryKey: ['billing-current', activeClient?.id] })
    }
  })

  useEffect(() => { loadRazorpayScript() }, [])

  async function handleSubscribe(planKey) {
    setFlash('')
    setCheckoutBusy(true)
    try {
      const ready = await loadRazorpayScript()
      if (!ready) {
        setFlash('Could not load Razorpay checkout. Check your connection.')
        return
      }

      const orderResponse = await createOrderMutation.mutateAsync(planKey)
      const { order, razorpayOrder, razorpayKeyId } = orderResponse

      if (!razorpayKeyId) {
        setFlash('Razorpay key id is missing. Ask the server admin to set RAZORPAY_KEY_ID in backend/.env.')
        return
      }

      const rzp = new window.Razorpay({
        key: razorpayKeyId,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        order_id: razorpayOrder.id,
        name: activeClient?.name || 'LeadCRM',
        description: `Plan: ${planKey}`,
        prefill: { email: user?.email || '', name: user?.fullName || '' },
        handler: async (response) => {
          try {
            await confirmMutation.mutateAsync({
              orderId: order.id,
              payload: {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              }
            })
          } catch (confirmError) {
            setFlash(getApiErrorMessage(confirmError, 'Payment captured but server confirmation failed. Contact support.'))
          }
        },
        modal: {
          ondismiss: () => setFlash('Checkout cancelled.')
        }
      })

      rzp.on('payment.failed', (resp) => {
        setFlash(`Payment failed: ${resp?.error?.description || 'unknown error'}`)
      })

      rzp.open()
    } catch (err) {
      setFlash(getApiErrorMessage(err, 'Could not start checkout.'))
    } finally {
      setCheckoutBusy(false)
    }
  }

  const plans = plansData?.plans || []
  const current = currentData?.subscription || null
  const currentPlan = currentData?.plan || null
  const razorpayConfigured = Boolean(currentData?.razorpayConfigured)

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Billing</h1>
          <p className="page-sub">Manage your subscription for {activeClient?.name || 'this workspace'}.</p>
        </div>
      </div>

      {!razorpayConfigured && (
        <div className="integration-alert integration-alert-warn" style={{ marginBottom: 20 }}>
          Razorpay is not configured on the server. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/.env`, then restart the backend.
        </div>
      )}

      <section className="chart-card integration-card" style={{ marginBottom: 20 }}>
        <div className="chart-title">Current subscription</div>
        {isLoading ? (
          <p className="integration-copy">Loading...</p>
        ) : current ? (
          <div className="integration-status-list">
            <div className="integration-status-row">
              <span>Plan</span>
              <span className="integration-pill ready">{currentPlan?.name || current.plan_key}</span>
            </div>
            <div className="integration-status-row">
              <span>Status</span>
              <span className={`integration-pill ${current.status === 'active' ? 'ready' : 'warn'}`}>{current.status}</span>
            </div>
            {current.current_period_end && (
              <div className="integration-status-row">
                <span>Renews</span>
                <span>{new Date(current.current_period_end).toLocaleDateString()}</span>
              </div>
            )}
          </div>
        ) : (
          <p className="integration-copy">No active subscription. Pick a plan below to get started.</p>
        )}
      </section>

      <div className="integration-grid">
        {plans.map((plan) => (
          <section key={plan.key} className="chart-card integration-card">
            <div className="chart-title">{plan.name}</div>
            <p className="integration-copy" style={{ fontSize: 22, fontWeight: 600 }}>{plan.priceDisplay}</p>
            <div className="integration-status-list">
              <div className="integration-status-row">
                <span>Monthly leads</span>
                <span>{plan.limits?.monthlyLeads || '—'}</span>
              </div>
              <div className="integration-status-row">
                <span>Agents</span>
                <span>{plan.limits?.agents || '—'}</span>
              </div>
            </div>
            <div className="integration-actions" style={{ marginTop: 16 }}>
              <button
                className="btn btn-primary"
                disabled={!razorpayConfigured || checkoutBusy || (current?.status === 'active' && current?.plan_key === plan.key)}
                onClick={() => handleSubscribe(plan.key)}
              >
                {current?.status === 'active' && current?.plan_key === plan.key
                  ? 'Current plan'
                  : checkoutBusy
                    ? 'Opening...'
                    : 'Subscribe'}
              </button>
            </div>
          </section>
        ))}
      </div>

      {flash && (
        <div className="auth-error integration-success" style={{ marginTop: 20 }}>{flash}</div>
      )}
    </div>
  )
}
