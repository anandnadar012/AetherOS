import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from './auth-context'

type AuthMode = 'signin' | 'signup'

export function AuthenticationScreen() {
  const { configured, signIn, signUp } = useAuth()
  const [mode, setMode] = useState<AuthMode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (mode === 'signup' && (displayName.trim().length < 1 || displayName.trim().length > 60)) {
      setError('Your display name must be between 1 and 60 characters.')
      return
    }
    setPending(true)
    setError('')
    setNotice('')
    try {
      const result = mode === 'signin'
        ? await signIn(email.trim(), password)
        : await signUp(email.trim(), password, displayName.trim(), username.trim().toLowerCase())
      if (result) setError(result)
      else if (mode === 'signup') setNotice('Account created. If email confirmation is enabled, check your inbox before signing in.')
    } catch {
      setError('A connection issue prevented that request. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return <main className="auth-page">
    <section className="auth-card" aria-labelledby="auth-title">
      <a className="auth-brand" href="/" aria-label="AetherOS home"><span className="auth-mark">✦</span><span>AETHER<span>OS</span></span></a>
      <p className="auth-eyebrow">A LITTLE BETTER, EVERY DAY</p>
      <h1 id="auth-title">{mode === 'signin' ? 'Welcome back.' : 'Start with one small step.'}</h1>
      <p className="auth-intro">{mode === 'signin' ? 'Sign in to continue your personal practice.' : 'Create your private AetherOS account.'}</p>

      {!configured ? <div className="auth-setup" role="status">
        <strong>Authentication setup needed</strong>
        <p>Set <code>VITE_SUPABASE_URL</code> and either <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> or <code>VITE_SUPABASE_ANON_KEY</code> in <code>frontend/.env.local</code>, then restart the development server. No private service key belongs in this app.</p>
      </div> : <>
        <div className="auth-mode" aria-label="Account access">
          <button type="button" aria-pressed={mode === 'signin'} className={mode === 'signin' ? 'selected' : ''} onClick={() => { setMode('signin'); setNotice(''); setError('') }}>Sign in</button>
          <button type="button" aria-pressed={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => { setMode('signup'); setNotice(''); setError('') }}>Create account</button>
        </div>
        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'signup' && <>
            <label>Display name
              <input value={displayName} onChange={event => setDisplayName(event.target.value)} autoComplete="name" maxLength={60} placeholder="How should we address you?" required />
            </label>
            <label>Username
              <input value={username} onChange={event => setUsername(event.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="your_name" minLength={3} maxLength={24} pattern="[A-Za-z][A-Za-z0-9_]{2,23}" title="3–24 letters, numbers, or underscores; start with a letter." required />
              <small>3–24 letters, numbers, or underscores. Uppercase letters are saved lowercase.</small>
            </label>
          </>}
          <label>Email address
            <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" required />
          </label>
          <label>Password
            <span className="auth-password-field">
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={8} required placeholder="At least 8 characters" />
              <button
                className="auth-password-toggle"
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onMouseDown={event => event.preventDefault()}
                onClick={() => setShowPassword(visible => !visible)}
              >
                {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </span>
          </label>
          {error && <p className="auth-message auth-error" role="alert">{error}</p>}
          {notice && <p className="auth-message auth-notice" role="status">{notice}</p>}
          <button className="auth-submit" type="submit" disabled={pending}>{pending ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
        </form>
        <p className="auth-privacy">Your personal records are protected by your account and database access policies.</p>
      </>}
    </section>
  </main>
}
