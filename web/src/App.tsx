import { useEffect, useState } from 'react'
import BotPage from './pages/Bot'
import CyberPage from './pages/Cyber'
import NbaPage from './pages/Nba'
import TodayPage from './pages/Today'

type Tab = 'today' | 'bot' | 'cyber' | 'nba'

// Solid glyphs read better at tab-bar size on glass.
const TABS: { id: Tab; label: string; icon: (on: boolean) => React.ReactNode }[] = [
  { id: 'today', label: 'Home', icon: () => <path d="M3.5 11L12 3.5 20.5 11v9.5h-6v-6h-5v6h-6z" fill="currentColor" /> },
  {
    id: 'bot',
    label: 'Bot',
    icon: () => <path d="M2 12h4l3-8 4 16 3-8h6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />,
  },
  { id: 'cyber', label: 'Cyber', icon: () => <path d="M12 2.5l8 3v6.2c0 5.1-3.4 8.8-8 9.8-4.6-1-8-4.7-8-9.8V5.5z" fill="currentColor" /> },
  {
    id: 'nba',
    label: 'NBA',
    icon: () => (
      <>
        <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="2" />
        <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" fill="none" stroke="currentColor" strokeWidth="2" />
      </>
    ),
  },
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
      <div className="backdrop" aria-hidden="true" />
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
              {t.icon(tab === t.id)}
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
