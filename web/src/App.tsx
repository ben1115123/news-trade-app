import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Basketball } from '@phosphor-icons/react/dist/csr/Basketball'
import { House } from '@phosphor-icons/react/dist/csr/House'
import { Pulse } from '@phosphor-icons/react/dist/csr/Pulse'
import { ShieldCheck } from '@phosphor-icons/react/dist/csr/ShieldCheck'
import type { Icon } from '@phosphor-icons/react'
import { NBA_LOGO } from './lib/logos'
import CyberMark from './components/CyberMark'
import LogoCheck from './pages/LogoCheck'
import Opening from './components/Opening'
import { shouldPlayOpening, type OpeningStyle } from './lib/opening'
import OpeningPicker from './pages/OpeningPicker'
import BotPage from './pages/Bot'
import CyberPage from './pages/Cyber'
import NbaPage from './pages/Nba'
import TodayPage from './pages/Today'
import { EASE, tick } from './components/motion'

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
            {tab === 'today' && (window.location.hash === '#/openings' ? <OpeningPicker /> : <TodayPage />)}
            {tab === 'bot' && <BotPage />}
            {tab === 'cyber' && <CyberPage />}
            {tab === 'nba' && (window.location.hash === '#/logos' ? <LogoCheck /> : <NbaPage />)}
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
