import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import Alert from '../components/Alert.jsx'
import Card from '../components/Card.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { useAuth } from '../lib/auth.jsx'
import { isSupabaseConfigured } from '../lib/supabase.js'

function toPlainAuthError(err) {
  const msg = err?.message || ''
  if (!msg) return 'Could not complete sign in. Please try again.'
  if (msg.toLowerCase().includes('invalid login credentials')) {
    return 'Incorrect email or password. Please check and try again.'
  }
  if (msg.toLowerCase().includes('user already registered')) {
    return 'An account with this email already exists. Try signing in instead.'
  }
  if (msg.toLowerCase().includes('email not confirmed')) {
    return 'Your email is not confirmed yet. Check your inbox or ask the project admin to disable email confirmation in Supabase Auth settings.'
  }
  return msg
}

export default function LoginPage() {
  const { user, loading, signIn, signUp } = useAuth()
  const navigate = useNavigate()

  const [mode, setMode] = useState('signin')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const [infoMessage, setInfoMessage] = useState(null)

  if (!isSupabaseConfigured) {
    return (
      <section className="mx-auto max-w-[420px] space-y-[24px]">
        <PageHeader
          title="Sign in"
          description="Sign in to submit crop prices or review submissions."
        />
        <EnvErrorAlert />
      </section>
    )
  }

  if (!loading && user) {
    return <Navigate to="/submit" replace />
  }

  const toggleMode = () => {
    setMode((prev) => (prev === 'signin' ? 'signup' : 'signin'))
    setError(null)
    setInfoMessage(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(null)
    setInfoMessage(null)

    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    if (mode === 'signup' && !fullName.trim()) {
      setError('Please enter your name.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'signin') {
        await signIn(email, password)
        navigate('/submit', { replace: true })
      } else {
        const { session } = await signUp(fullName, email, password)
        if (session) {
          navigate('/submit', { replace: true })
        } else {
          setInfoMessage(
            'Account created. Please check your email to confirm your address, then sign in.',
          )
          setMode('signin')
        }
      }
    } catch (err) {
      setError(toPlainAuthError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-[420px] space-y-[24px]">
      <PageHeader
        title={mode === 'signin' ? 'Sign in' : 'Create account'}
        description="Sign in to submit crop prices or review submissions."
      />

      <Card>
        <form onSubmit={handleSubmit} className="space-y-[14px]">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-full-name"
                className="mb-[6px] block text-[14px] font-normal text-[#505050]"
              >
                Full name
              </label>
              <input
                id="auth-full-name"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value)
                  setError(null)
                }}
                placeholder="e.g. Jean Uwimana"
                className="h-[48px] w-full rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] text-[16px] font-normal text-[#0E0E0E] focus:border-[#1A6FD4] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-[6px] block text-[14px] font-normal text-[#505050]"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setError(null)
              }}
              placeholder="you@example.com"
              className="h-[48px] w-full rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] text-[16px] font-normal text-[#0E0E0E] focus:border-[#1A6FD4] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-[6px] block text-[14px] font-normal text-[#505050]"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={
                mode === 'signin' ? 'current-password' : 'new-password'
              }
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                setError(null)
              }}
              placeholder="Minimum 6 characters"
              className="h-[48px] w-full rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] text-[16px] font-normal text-[#0E0E0E] focus:border-[#1A6FD4] focus:outline-none"
            />
          </div>

          <div className="pt-[6px]">
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary w-full"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign in'
                  : 'Create account'}
            </button>
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          {infoMessage && <Alert variant="success">{infoMessage}</Alert>}

          <div className="border-t border-[#E5E7EB] pt-[14px] text-center">
            <button
              type="button"
              onClick={toggleMode}
              className="cursor-pointer border-0 bg-transparent text-[15px] font-normal text-[#1A6FD4] underline underline-offset-4 hover:text-[#0E0E0E]"
            >
              {mode === 'signin'
                ? 'Need an account? Create account'
                : 'Already have an account? Sign in'}
            </button>
          </div>
        </form>
      </Card>
    </section>
  )
}
