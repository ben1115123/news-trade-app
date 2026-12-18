import { useState } from 'react'
import { supabase } from '../supabase'

export default function Login() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMsg({ kind: 'err', text: error.message })
    } else {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      if (error) setMsg({ kind: 'err', text: /database error|signups are closed/i.test(error.message) ? 'Sign-ups are closed: this email isn\'t on the Pulse allowlist.' : error.message })
      else {
        setMsg({ kind: 'ok', text: 'Check your email (and spam) for the confirmation link. Tap it, then come back here and sign in. If the link opens a page that doesn\'t load, that\'s fine: the account is confirmed.' })
        setMode('signin')
      }
    }
    setBusy(false)
  }

  return (
    <div className="glass bot-card login">
      <h2 className="h2">{mode === 'signin' ? 'Bot status is private' : 'Create your account (once)'}</h2>
      <p className="sub">
        {mode === 'signin'
          ? 'Sign in to see the trading bot. News and NBA work without signing in.'
          : 'Use the allowlisted email and a password of 10+ characters. You will get a confirmation email; tap the link, then come back and sign in.'}
      </p>
      <form onSubmit={submit}>
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            minLength={10}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="btn btn--wide" disabled={busy}>
          {busy ? '…' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>
      {msg && <div className={'banner ' + (msg.kind === 'ok' ? 'banner--ok' : 'banner--crit')}>{msg.text}</div>}
      <button className="link" onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}>
        {mode === 'signin' ? 'First time? Create your account' : 'Have an account? Sign in'}
      </button>
      <a className="link login-demo" href="#/bot/demo">
        See how it looks with sample data
      </a>
    </div>
  )
}
