import { useEffect, useState } from 'react'
import BotPage from './pages/Bot'
import CyberPage from './pages/Cyber'
import NbaPage from './pages/Nba'
import TodayPage from './pages/Today'

type Tab = 'today' | 'bot' | 'cyber' | 'nba'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: 'Today', icon: 'M4 5h16M4 12h16M4 19h10' },
  { id: 'bot', label: 'Bot', icon: 'M3 12h4l3-8 4 16 3-8h4' },
  { id: 'cyber', label: 'Cyber', icon: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z' },
  { id: 'nba', label: 'NBA', icon: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18' },
]

function readTab(): Tab {
  const h = window.location.hash.replace('#/', '')
  return h === 'bot' || h === 'cyber' || h === 'nba' ? h : 'today'
}

export default function App() {
  const [tab, setTab] = useState<Tab>(readTab)

  useEffect(() => {
    const onHash = () => setTab(readTab())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const go = (t: Tab) => {
    window.location.hash = '/' + t
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="shell">
      <main className="page">
        {tab === 'today' && <TodayPage />}
        {tab === 'bot' && <BotPage />}
        {tab === 'cyber' && <CyberPage />}
        {tab === 'nba' && <NbaPage />}
      </main>
      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={'tab' + (tab === t.id ? ' tab--on' : '')}
            onClick={() => go(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
