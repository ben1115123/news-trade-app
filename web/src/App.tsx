import { Suspense, lazy, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Basketball } from '@phosphor-icons/react/dist/csr/Basketball'
import { House } from '@phosphor-icons/react/dist/csr/House'
import { Pulse } from '@phosphor-icons/react/dist/csr/Pulse'
import { ShieldCheck } from '@phosphor-icons/react/dist/csr/ShieldCheck'
import type { Icon } from '@phosphor-icons/react'
import { NBA_LOGO } from './lib/logos'
import CyberMark from './components/CyberMark'
import Opening from './components/Opening'
import { shouldPlayOpening, type OpeningStyle } from './lib/opening'
import TodayPage from './pages/Today'
import ErrorBoundary from './components/ErrorBoundary'
import { EASE, Skeleton, tick } from './components/motion'

// Home ships with the app; the other tabs load on their own, then are fetched ahead while idle.
const pages = { bot: () => import('./pages/Bot'), cyber: () => import('./pages/Cyber'), nba: () => import('./pages/Nba') }
const BotPage = lazy(pages.bot)
const CyberPage = lazy(pages.cyber)
const NbaPage = lazy(pages.nba)
const LogoCheck = lazy(() => import('./pages/LogoCheck'))
const OpeningPicker = lazy(() => import('./pages/OpeningPicker'))

type Tab = 'today' | 'bot' | 'cyber' | 'nba'

const TABS: { id: Tab; label: string; Icon: Icon }[] = [
  { id: 'today', label: 'Home', Icon: House },
  { id: 'bot', label: 'Bot', Icon: Pulse },
  { id: 'cyber', label: 'Cyber', Icon: ShieldCheck },
  { id: 'nba', label: 'NBA', Icon: Basketball },
]

function readTab(): Tab {
  const h = window.location.hash.replace('#/', '')
  if (h === 'logos') return 'nba' // hidden logo-check page, shown under the NBA tab
  if (h === 'openings') return 'today' // hidden opening picker, shown under the Home tab
  if (h.startsWith('nba')) return 'nba' // includes #/nba/game/<id> and #/nba/team/<abbr>
  if (h.startsWith('bot')) return 'bot' // includes #/bot/demo
  return h === 'cyber' ? h : 'today'
}

// Opened straight on another tab (a notification does this): start fetching it before the first render.
const first = readTab()
if (first !== 'today') pages[first]().catch(() => undefined)

export default function App() {
  const [tab, setTab] = useState<Tab>(readTab)
  // The opening is an overlay: the app renders and loads underneath it (components/Opening.tsx).
  const [opening, setOpening] = useState<boolean | OpeningStyle>(() => shouldPlayOpening())
  useEffect(() => {
    const replay = (e: Event) => setOpening((e as CustomEvent<OpeningStyle | undefined>).detail ?? true)
    window.addEventListener('pulse:opening', replay)
    return () => window.removeEventListener('pulse:opening', replay)
  }, [])

  useEffect(() => {
    const onHash = () => setTab(readTab())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Fetch the other tabs once the first page has settled, so the first tap on each is instant.
  useEffect(() => {
    const id = setTimeout(() => {
      for (const load of [...Object.values(pages), () => import('./pages/NbaGame'), () => import('./pages/NbaTeam')]) load().catch(() => undefined)
    }, 2500)
    return () => clearTimeout(id)
  }, [])

  const go = (t: Tab) => {
    if (t === tab) {
      // Re-tapping the tab leaves a sub-page (a game or team) first, then scrolls to the top
      if (window.location.hash.replace('#/', '') !== t) window.location.hash = '/' + t
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    tick()
    window.location.hash = '/' + t
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="shell">
      {opening && <Opening key={String(opening)} style={typeof opening === 'string' ? opening : undefined} onDone={() => setOpening(false)} />}
      <div className="backdrop" aria-hidden="true" />
      <main className="page">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }}
            transition={{ duration: 0.26, ease: EASE }}
          >
            <ErrorBoundary>
              <Suspense fallback={<Skeleton h={260} r={24} style={{ marginTop: 8 }} />}>
                {tab === 'today' && (window.location.hash === '#/openings' ? <OpeningPicker /> : <TodayPage />)}
                {tab === 'bot' && <BotPage />}
                {tab === 'cyber' && <CyberPage />}
                {tab === 'nba' && (window.location.hash === '#/logos' ? <LogoCheck /> : <NbaPage />)}
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        </AnimatePresence>
      </main>
      <nav className="tabbar" aria-label="Sections">
        {TABS.map(({ id, label, Icon }) => {
          const on = tab === id
          return (
            <motion.button
              key={id}
              className={'tab' + (on ? ' tab--on' : '')}
              onClick={() => go(id)}
              aria-current={on ? 'page' : undefined}
              whileTap={{ scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 600, damping: 30 }}
            >
              {on && <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
              <motion.span
                className="tab-icon"
                animate={{ y: on ? -1 : 0, scale: on ? 1.08 : 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 26 }}
              >
                {id === 'nba' ? (
                  <span className="tab-logo tab-logo--nba"><img src={NBA_LOGO} alt="" /></span>
                ) : id === 'cyber' ? (
                  <CyberMark size={23} className="tab-logo" />
                ) : (
                  <Icon size={23} weight={on ? 'fill' : 'regular'} />
                )}
              </motion.span>
              <span className="tab-label">{label}</span>
            </motion.button>
          )
        })}
      </nav>
    </div>
  )
}
