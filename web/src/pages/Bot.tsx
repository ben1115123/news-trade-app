import { Pulse } from '@phosphor-icons/react/dist/csr/Pulse'
import Login from '../components/Login'
import { supabase } from '../supabase'
import { useSession } from '../lib/useSession'
import { Suspense, lazy, useEffect, useState } from 'react'
import BotStatus from './BotStatus'

const BotDemo = lazy(() => import('./BotDemo'))

const isDemo = () => window.location.hash.startsWith('#/bot/demo')

export default function BotPage() {
  const session = useSession()
  const [demo, setDemo] = useState(isDemo)
  useEffect(() => {
    const on = () => setDemo(isDemo())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  if (demo) return <Suspense fallback={null}><BotDemo /></Suspense>
  if (session === undefined) return <p className="empty">Loading…</p>
  return (
    <>
      <header className="cy-head">
        <span className="bot-mark" aria-hidden="true">
          <Pulse size={26} weight="bold" />
        </span>
        <div style={{ flex: 1 }}>
          <h1>Bot</h1>
          <div className="sub" style={{ margin: 0 }}>{session ? 'Trading bot · status from the server' : 'Trading bot · private to your login'}</div>
        </div>
        {session && (
          <button className="link" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        )}
      </header>
      {session ? <BotStatus email={session.user.email ?? ''} /> : <Login />}
    </>
  )
}
