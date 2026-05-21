import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider } from './auth/AuthProvider'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import Dashboard from './screens/Dashboard'
import Pipeline from './screens/Pipeline'
import Contacts from './screens/Contacts'
import Inbox from './screens/Inbox'
import Analytics from './screens/Analytics'
import Integrations from './screens/Integrations'
import Billing from './screens/Billing'
import LeadForm from './screens/LeadForm'
import AuthScreen from './screens/AuthScreen'
import ForgotPassword from './screens/ForgotPassword'
import ResetPassword from './screens/ResetPassword'

const queryClient = new QueryClient()

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/auth" element={<AuthScreen />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/lead-form" element={<LeadForm />} />
            <Route path="/lead-form/:clientId" element={<LeadForm />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<Layout />}>
                <Route index element={<Navigate to="/dashboard" replace />} />
                <Route path="dashboard" element={<Dashboard />} />
                <Route path="pipeline"  element={<Pipeline />} />
                <Route path="contacts"  element={<Contacts />} />
                <Route path="inbox"     element={<Inbox />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="integrations" element={<Integrations />} />
                <Route path="billing" element={<Billing />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
