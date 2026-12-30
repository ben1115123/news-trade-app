import { useNba, etDateForKlDay, type DayData } from '../lib/nbaApi'
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight'
import { nbaRoute, openGame, openTeam, type NbaRoute } from '../lib/route'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Headshot, Leaders, QuarterTable, Score, Section, SyncedAgo, availability, klDay, logoOf, returnLabel, useSnapshot } from '../components/nbaShared'
import NewsList from '../components/NewsList'
import FeedHealthBanner from '../components/FeedHealthBanner'
import StoryList, { StorySkeleton } from '../components/StoryList'
import { EASE, Skeleton, fadeUp, itemVariants, listVariants, press, tick } from '../components/motion'
import { NBA_LOGO, sizedLogo, teamLogo } from '../lib/logos'
import { supabase } from '../supabase'
import type { Injuries, Injury, NbaGame, NbaSide, NewsItem, Scoreboard, Standings, StandingTeam } from '../types'
import { ago, klTime } from '../lib/time'
import { useNow } from '../lib/useNow'

const NbaGamePage = lazy(() => import('./NbaGame'))
const NbaTeam = lazy(() => import('./NbaTeam'))

const FILTERS = [
  { id: 'trade', label: 'Trades' },
  { id: 'injury', label: 'Injuries & returns' },
  { id: 'result', label: 'Results' },
  { id: 'milestone', label: 'Career highs & records' },
  { id: 'streak', label: 'Streaks' },
  { id: 'rumor', label: 'Rumors' },
  { id: 'signing', label: 'Signings' },
  { id: 'league', label: 'League & off-court' },
]

type View = 'games' | 'news' | 'injuries' | 'table'
const VIEWS: { id: View; label: string }[] = [
  { id: 'games', label: 'Games' },
  { id: 'news', label: 'News' },
  { id: 'injuries', label: 'Injuries' },
  { id: 'table', label: 'Table' },
]

/** Follows #/nba/game/<id> and #/nba/team/<abbr>; remembers the list's scroll so Back returns to the same spot. */
function useNbaRoute(): NbaRoute {
  const [route, setRoute] = useState<NbaRoute>(nbaRoute)
  useEffect(() => {
    const saved: { y: number } = { y: 0 }
    const onHash = () => {
      const next = nbaRoute()
      setRoute((prev) => {
        if (prev.kind === 'main' && next.kind !== 'main') saved.y = window.scrollY
        if (next.kind === 'main' && prev.kind !== 'main') requestAnimationFrame(() => window.scrollTo({ top: saved.y }))
        else if (next.kind !== 'main') requestAnimationFrame(() => window.scrollTo({ top: 0 }))
        return next
      })
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return route
}

export default function NbaPage() {
  const [view, setView] = useState<View>('games')
  const go = (v: View) => {
    tick()
    setView(v)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const scores = useSnapshot<Scoreboard>('scoreboard')
  const now = useNow()
  const route = useNbaRoute()
  if (route.kind === 'game') return <Suspense fallback={<Skeleton h={320} r={24} />}><NbaGamePage key={route.id} id={route.id} /></Suspense>
  if (route.kind === 'team') return <Suspense fallback={<Skeleton h={320} r={24} />}><NbaTeam key={route.abbr} abbr={route.abbr} /></Suspense>
  return (
    <>
      <motion.header className="cy-head" {...fadeUp}>
        <span className="nba-mark" aria-hidden="true">
          <img src={NBA_LOGO} alt="" />
        </span>
        <div style={{ flex: 1 }}>
          <h1>NBA</h1>
          <div className="sub" style={{ margin: 0 }}>
            {scores.updated ? `Updated ${ago(scores.updated, now)}` : '…'} · times in KL
          </div>
        </div>
      </motion.header>
      <div className="seg seg--glass" role="tablist">
        {VIEWS.map((v) => (
          <motion.button key={v.id} role="tab" aria-selected={view === v.id} className={'seg-btn' + (view === v.id ? ' seg-btn--on' : '')} onClick={() => go(v.id)} whileTap={{ scale: 0.94 }}>
            {view === v.id && <motion.span layoutId="nba-seg" className="seg-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
            {v.label}
          </motion.button>
        ))}
      </div>
      <FeedHealthBanner category="nba" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: EASE }}>
          {view === 'games' && <Games scores={scores} onGo={go} />}
          {view === 'news' && <NewsList category="nba" filters={FILTERS} />}
          {view === 'injuries' && <InjuryReport />}
          {view === 'table' && <StandingsView />}
        </motion.div>
      </AnimatePresence>
    </>
  )
}

/* ─────────── helpers ─────────── */

const addDays = (key: string, n: number) => {
  const d = new Date(key + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
function dayLabel(key: string, now: number) {
  const today = klDay(new Date(now))
  if (key === today) return 'Today'
  if (key === addDays(today, 1)) return 'Tomorrow'
  if (key === addDays(today, -1)) return 'Yesterday'
  return new Date(key + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
const margin = (g: NbaGame) => Math.abs((g.home.score ?? 0) - (g.away.score ?? 0))


/* ─────────── Live score ─────────── */


/* ─────────── Games ─────────── */

/** Any day's games: a strip of days (two weeks back, a week ahead); today keeps the live layout. */
let pickedDay: string | null = null // survives a trip to a game page and back
function Games({ scores, onGo }: { scores: ReturnType<typeof useSnapshot<Scoreboard>>; onGo: (v: View) => void }) {
  const [day, setDay] = useState<string | null>(pickedDay)
  const pick = (d: string | null) => {
    tick()
    pickedDay = d
    setDay(d)
  }
  return (
    <>
      <DayStrip day={day} onPick={pick} />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={day ?? 'now'} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2, ease: EASE }}>
          {day ? <DayGames day={day} /> : <GamesNow scores={scores} onGo={onGo} />}
        </motion.div>
      </AnimatePresence>
    </>
  )
}

function DayStrip({ day, onPick }: { day: string | null; onPick: (d: string | null) => void }) {
  const today = klDay(new Date())
  const days = useMemo(() => {
    const out: string[] = []
    for (let i = -14; i <= 7; i++) {
      const d = new Date(today + 'T12:00:00Z')
      d.setUTCDate(d.getUTCDate() + i)
      out.push(d.toISOString().slice(0, 10))
    }
    return out
  }, [today])
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    el?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [])
  const sel = day ?? today
  return (
    <div className="day-strip" ref={ref} role="group" aria-label="Pick a day">
      {days.map((d) => {
        const dt = new Date(d + 'T12:00:00Z')
        const on = d === sel
        return (
          <motion.button key={d} className={'day-chip' + (on ? ' day-chip--on' : '') + (d === today ? ' day-chip--today' : '')} aria-pressed={on} onClick={() => onPick(d === today ? null : d)} whileTap={{ scale: 0.92 }}>
            {on && <motion.span layoutId="day-pill" className="day-pill" transition={{ type: 'spring', stiffness: 480, damping: 36 }} />}
            <span className="day-wd">{d === today ? 'Today' : dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })}</span>
            <span className="day-n num">{dt.getUTCDate()}</span>
          </motion.button>
        )
      })}
    </div>
  )
}

function DayGames({ day }: { day: string }) {
  const { data, error, loading } = useNba<DayData>(`type=day&date=${etDateForKlDay(day)}`, (d) => d.games.some((g) => g.state === 'in'))
  const label = new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  if (error && !data) return <div className="banner banner--crit">Couldn't load {label}: {error}</div>
  if (loading && !data) return <Skeleton h={320} r={22} />
  const games = [...(data?.games ?? [])].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  const finals = games.filter((g) => g.state === 'post').length
  return (
    <Section title={label} note={games.length ? (finals === games.length ? `${games.length} results` : `${games.length} games · times in KL`) : undefined}>
      {games.length ? <GameList games={games} /> : <p className="empty">No games on this day.</p>}
    </Section>
  )
}

function GamesNow({ scores, onGo }: { scores: ReturnType<typeof useSnapshot<Scoreboard>>; onGo: (v: View) => void }) {
  const now = useNow(30_000)
  const { data, error } = scores

  const plan = useMemo(() => {
    if (!data) return null
    const seen = new Set<string>()
    const all = [...(data.yesterday?.games ?? []), ...(data.today?.games ?? []), ...(data.tomorrow?.games ?? [])]
      .filter((g) => (seen.has(g.id) ? false : (seen.add(g.id), true)))
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
    const live = all.filter((g) => g.state === 'in')
    const finals = all.filter((g) => g.state === 'post')
    const lastDay = finals.length ? klDay(finals[finals.length - 1].date) : null
    const results = finals.filter((g) => klDay(g.date) === lastDay)
    const pre = all.filter((g) => g.state === 'pre')
    const nextDay = pre.length ? klDay(pre[0].date) : null
    const upcoming = pre.filter((g) => klDay(g.date) === nextDay)
    const closest = [...results].sort((a, b) => margin(a) - margin(b))[0] ?? null
    const hero = live[0] ?? closest
    return { live, results, lastDay, upcoming, nextDay, hero }
  }, [data])

  if (error) return <div className="banner banner--crit">{error}</div>
  if (!plan)
    return (
      <div className="glass glass--hero nba-hero" aria-hidden="true">
        <Skeleton h={22} w={110} r={8} />
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 22 }}>
          <Skeleton h={64} w={64} r={20} />
          <Skeleton h={48} w={120} r={12} />
          <Skeleton h={64} w={64} r={20} />
        </div>
        <Skeleton h={70} r={14} style={{ marginTop: 18 }} />
      </div>
    )

  const restLive = plan.live.filter((g) => g !== plan.hero)
  const restResults = plan.results.filter((g) => g !== plan.hero)

  return (
    <>
      {plan.hero && <GameHero key={plan.hero.id} g={plan.hero} updated={scores.updated} label={plan.hero.state === 'in' ? null : 'Closest finish'} />}

      {restLive.length > 0 && (
        <Section title="Also live">
          <GameList games={restLive} />
        </Section>
      )}

      {plan.upcoming.length > 0 && plan.nextDay && (
        <Section title={`${dayLabel(plan.nextDay, now)} · tip-offs in KL`}>
          <motion.div className="upcoming" variants={listVariants} initial="hidden" animate="show">
            {plan.upcoming.map((g) => (
              <motion.button key={g.id} className="up-card" variants={itemVariants} onClick={() => (tick(), openGame(g.id))} whileTap={{ scale: 0.97 }}>
                <div className="up-time">{klTime(g.date)}</div>
                <div className="up-teams">
                  <img className="team-logo" src={logoOf(g.away)} alt="" width={26} height={26} loading="lazy" />
                  <span>{g.away.abbr}</span>
                  <span className="muted small">@</span>
                  <span>{g.home.abbr}</span>
                  <img className="team-logo" src={logoOf(g.home)} alt="" width={26} height={26} loading="lazy" />
                </div>
                <div className="up-meta">
                  {g.away.record ?? '–'} · {g.home.record ?? '–'}
                  {g.broadcast ? ` · ${g.broadcast}` : ''}
                </div>
              </motion.button>
            ))}
          </motion.div>
        </Section>
      )}

      {restResults.length > 0 && plan.lastDay && (
        <Section title={`${dayLabel(plan.lastDay, now)} · results`} note="Tap a game for quarters · box score">
          <GameList games={restResults} />
        </Section>
      )}

      <Headlines />
      <InjuryTeaser onSeeAll={() => onGo('injuries')} />
      <TableTeaser onSeeAll={() => onGo('table')} />
    </>
  )
}


function GameHero({ g, label, updated }: { g: NbaGame; label: string | null; updated: string | null }) {
  const live = g.state === 'in'
  const glow = (c: string | null | undefined, x: string) => (c ? `radial-gradient(circle at ${x} 30%, ${c}55, transparent 55%)` : '')
  const bg = [glow(g.away.color, '12%'), glow(g.home.color, '88%')].filter(Boolean).join(', ')
  return (
    <motion.div className={'glass glass--hero nba-hero' + (live ? ' nba-hero--live' : '')} {...fadeUp}>
      {bg && <span className="hero-glow" style={{ background: bg }} aria-hidden="true" />}
      <div className="row-between">
        {live ? (
          <span className="live-badge">LIVE · {g.detail}</span>
        ) : (
          <span className="final-badge">{label ? `${label} · ` : ''}{g.detail || 'Final'}</span>
        )}
        <span className="small muted">{klTime(g.date)} KL</span>
      </div>

      <div className="hero-teams">
        <HeroTeam s={g.away} done={g.state === 'post'} />
        <div className="hero-score">
          <div className="num">
            <span className={g.state === 'post' && !g.away.winner ? 'dim' : ''}><Score value={g.away.score} big /></span>
            <span className="colon">:</span>
            <span className={g.state === 'post' && !g.home.winner ? 'dim' : ''}><Score value={g.home.score} big /></span>
          </div>
          {g.state === 'post' && <div className="small muted">Won by {margin(g)}</div>}
          {live && <SyncedAgo at={updated} />}
        </div>
        <HeroTeam s={g.home} done={g.state === 'post'} />
      </div>

      <QuarterTable g={g} />
      <Leaders g={g} />
      {g.headline && <p className="hero-headline">{g.headline}</p>}
    </motion.div>
  )
}

function HeroTeam({ s, done }: { s: NbaSide; done: boolean }) {
  return (
    <motion.button className={'hero-team hero-team--btn' + (done && !s.winner ? ' hero-team--lost' : '')} onClick={() => (tick(), openTeam(s.abbr))} title={`${s.name} team page`} {...press}>
      <img className="team-logo" src={logoOf(s, 256)} alt="" width={58} height={58} />
      <div className="hero-abbr">{s.abbr}</div>
      <div className="small muted">{s.record ?? s.name}</div>
    </motion.button>
  )
}



function GameList({ games }: { games: NbaGame[] }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <motion.ul className="glass story-panel game-list" variants={listVariants} initial="hidden" animate="show">
      {games.map((g) => {
        const isOpen = open === g.id
        const done = g.state === 'post'
        return (
          <motion.li key={g.id} variants={itemVariants} className="g-item">
            <motion.button
              className="g-row"
              aria-expanded={isOpen}
              onClick={() => {
                tick()
                setOpen(isOpen ? null : g.id)
              }}
              {...press}
            >
              {[g.away, g.home].map((s, i) => (
                <span key={i} className={'g-side' + (i ? ' g-side--home' : '') + (done && !s.winner ? ' g-side--lost' : '')}>
                  <img className="team-logo" src={logoOf(s)} alt="" width={30} height={30} loading="lazy" />
                  <span className="g-abbr">{s.abbr}</span>
                  <span className="g-score num"><Score value={s.score} /></span>
                </span>
              ))}
              <span className="g-status">
                {g.state === 'in' ? <span className="live-dot" /> : null}
                {g.state === 'in' ? g.detail : done ? (g.detail === 'Final' ? 'Final' : g.detail) : klTime(g.date)}
              </span>
            </motion.button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  className="g-more"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: EASE }}
                >
                  {g.state !== 'pre' && <QuarterTable g={g} />}
                  {g.state !== 'pre' && <Leaders g={g} compact />}
                  {g.headline && <p className="hero-headline">{g.headline}</p>}
                  <div className="g-links">
                    {[g.away, g.home].map((s) => (
                      <motion.button key={s.abbr} className="g-team-link" onClick={() => (tick(), openTeam(s.abbr))} {...press}>
                        <img className="team-logo" src={logoOf(s)} alt="" width={18} height={18} />
                        {s.abbr}
                      </motion.button>
                    ))}
                    <motion.button className="g-box-link" onClick={() => (tick(), openGame(g.id))} {...press}>
                      {g.state === 'pre' ? 'Preview' : 'Box score'} <CaretRight size={13} weight="bold" />
                    </motion.button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.li>
        )
      })}
    </motion.ul>
  )
}

/* ─────────── Headlines teaser ─────────── */

const KICK: Record<string, string> = {
  trade: 'Trade', injury: 'Injury', milestone: 'Career high', result: 'Result', streak: 'Streak', signing: 'Signing', rumor: 'Rumor',
}

function Headlines() {
  const now = useNow()
  const [items, setItems] = useState<NewsItem[] | null>(null)
  useEffect(() => {
    supabase
      .from('news_feed')
      .select('id,category,source,title,url,summary,tags,published_at,also_sources')
      .eq('category', 'nba')
      .overlaps('tags', ['trade', 'milestone', 'injury', 'signing', 'streak'])
      .order('published_at', { ascending: false })
      .limit(4)
      .then(({ data }) => setItems((data as NewsItem[]) ?? []))
  }, [])
  if (items && items.length === 0) return null
  return (
    <Section title="Headlines">
      {items ? (
        <div className="glass st-panel">
          <StoryList items={items} now={now} grouped={false} kicker={(tags) => {
            const k = ['trade', 'milestone', 'injury', 'signing', 'streak'].find((t) => tags.includes(t))
            return k ? { text: KICK[k], danger: false } : null
          }} />
        </div>
      ) : (
        <StorySkeleton rows={3} />
      )}
    </Section>
  )
}

/* ─────────── Injuries ─────────── */


function InjuryRow({ i, now }: { i: Injury; now: number }) {
  const [open, setOpen] = useState(false)
  const a = availability(i)
  const back = returnLabel(i, now)
  return (
    <motion.li className="inj" variants={itemVariants}>
      <button className="inj-row" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="inj-face">
          <Headshot href={i.headshot} team={i.team} size={48} />
          <img className="inj-badge" src={teamLogo(i.team)} alt="" width={20} height={20} loading="lazy" />
        </span>
        <span className="inj-body">
          <span className="inj-top">
            <span className="inj-name">{i.player}</span>
            <span className={`pill pill--${a.tone}`}>{a.label}</span>
          </span>
          <span className="inj-meta">
            {i.team}
            {i.pos ? ` · ${i.pos}` : ''}
            {i.injury ? ` · ${i.injury}${i.detail ? ` (${i.detail.toLowerCase()})` : ''}` : ''}
          </span>
          {back && <span className="inj-back">{back}</span>}
          {i.note && <span className={'inj-note' + (open ? ' inj-note--open' : '')}>{i.note}</span>}
          <span className="inj-when">Updated {ago(i.updated, now)}</span>
        </span>
      </button>
      {open && (
        <motion.button className="inj-team-link" onClick={() => (tick(), openTeam(i.team))} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} {...press}>
          <img className="team-logo" src={teamLogo(i.team)} alt="" width={18} height={18} />
          {i.team} team page <CaretRight size={12} weight="bold" />
        </motion.button>
      )}
    </motion.li>
  )
}

function InjuryReport() {
  const now = useNow()
  const { data, updated, error } = useSnapshot<Injuries>('injuries')
  const [filter, setFilter] = useState<'all' | 'out' | 'gtd'>('all')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(30)
  const players = data?.players ?? []
  const counts = {
    all: players.length,
    out: players.filter((p) => availability(p).tone === 'out').length,
    gtd: players.filter((p) => availability(p).tone !== 'out').length,
  }
  const term = q.trim().toLowerCase()
  const shown = players
    .filter((p) => (filter === 'all' ? true : filter === 'out' ? availability(p).tone === 'out' : availability(p).tone !== 'out'))
    .filter((p) => !term || p.player.toLowerCase().includes(term) || p.team.toLowerCase() === term || p.team_name.toLowerCase().includes(term))

  if (error) return <div className="banner banner--crit">{error}</div>
  return (
    <>
      <p className="sub">League injury report · updated {ago(updated, now)} · tap a player for the latest note</p>
      <div className="chips">
        {([
          ['all', 'All'],
          ['out', 'Out'],
          ['gtd', 'Game-time calls'],
        ] as const).map(([id, label]) => (
          <motion.button
            key={id}
            className={'chip' + (filter === id ? ' chip--on' : '')}
            onClick={() => {
              tick()
              setFilter(id)
              setLimit(30)
            }}
            whileTap={{ scale: 0.94 }}
          >
            {filter === id && <motion.span layoutId="inj-chip" className="chip-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
            {label}
            {data && <span className="chip-n">{counts[id]}</span>}
          </motion.button>
        ))}
      </div>
      <input className="search" type="search" placeholder="Search player or team (e.g. LAL, Celtics)" value={q} onChange={(e) => setQ(e.target.value)} />
      {!data ? (
        <div className="glass story-panel">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="story" aria-hidden="true">
              <Skeleton h={48} w={48} r={24} />
              <div style={{ flex: 1 }}>
                <Skeleton h={14} w="50%" />
                <Skeleton h={10} w="70%" style={{ marginTop: 8 }} />
              </div>
            </div>
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="empty">No players match.</p>
      ) : (
        <>
          <motion.ul key={filter + term} className="glass story-panel inj-list" variants={listVariants} initial="hidden" animate="show">
            {shown.slice(0, limit).map((p) => (
              <InjuryRow key={p.id} i={p} now={now} />
            ))}
          </motion.ul>
          {shown.length > limit && (
            <motion.button className="btn btn--ghost more" onClick={() => setLimit((l) => l + 30)} {...press}>
              Show more ({shown.length - limit})
            </motion.button>
          )}
        </>
      )}
      <p className="sub">Out/Day-to-day from ESPN. Probable, Questionable and Doubtful come from the latest reporter note.</p>
    </>
  )
}

function InjuryTeaser({ onSeeAll }: { onSeeAll: () => void }) {
  const now = useNow()
  const { data } = useSnapshot<Injuries>('injuries')
  if (!data || data.players.length === 0) return null
  return (
    <Section
      title="Injury report"
      action={
        <button className="link" onClick={onSeeAll}>
          All {data.players.length} →
        </button>
      }
    >
      <motion.ul className="glass story-panel inj-list" variants={listVariants} initial="hidden" animate="show">
        {data.players.slice(0, 4).map((p) => (
          <InjuryRow key={p.id} i={p} now={now} />
        ))}
      </motion.ul>
    </Section>
  )
}

/* ─────────── Standings ─────────── */

const streakTone = (s: string) => {
  const n = parseInt(s.slice(1), 10)
  if (s.startsWith('W') && n >= 3) return 'hot'
  if (s.startsWith('L') && n >= 3) return 'cold'
  return ''
}
const confShort = (n: string) => n.replace(' Conference', '').replace('Eastern', 'East').replace('Western', 'West')

function TableTeaser({ onSeeAll }: { onSeeAll: () => void }) {
  const { data } = useSnapshot<Standings>('standings')
  if (!data) return null
  return (
    <Section
      title="Top of the table"
      action={
        <button className="link" onClick={onSeeAll}>
          Full table →
        </button>
      }
    >
      <motion.div className="mini-tables" variants={listVariants} initial="hidden" animate="show">
        {data.conferences.map((c) => (
          <motion.div key={c.name} className="glass mini-table" variants={itemVariants}>
            <div className="kicker">{confShort(c.name)}</div>
            {c.teams.slice(0, 4).map((t, i) => (
              <button key={t.abbr} className="mini-row" onClick={() => (tick(), openTeam(t.abbr))}>
                <span className="muted">{t.seed ?? i + 1}</span>
                <img className="team-logo" src={sizedLogo(t.logo) ?? teamLogo(t.abbr)} alt="" width={22} height={22} loading="lazy" />
                <span className="mini-abbr">{t.abbr}</span>
                <span className="mini-rec">
                  {t.wins}-{t.losses}
                </span>
              </button>
            ))}
          </motion.div>
        ))}
      </motion.div>
    </Section>
  )
}

function StandingsView() {
  const now = useNow()
  const { data, updated, error } = useSnapshot<Standings>('standings')
  const [conf, setConf] = useState(0)
  if (error) return <div className="banner banner--crit">{error}</div>
  if (!data) return <Skeleton h={420} r={22} />
  const c = data.conferences[conf]
  return (
    <>
      <div className="chips">
        {data.conferences.map((x, i) => (
          <motion.button
            key={x.name}
            className={'chip' + (conf === i ? ' chip--on' : '')}
            onClick={() => {
              tick()
              setConf(i)
            }}
            whileTap={{ scale: 0.94 }}
          >
            {conf === i && <motion.span layoutId="conf-chip" className="chip-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
            {confShort(x.name)}
          </motion.button>
        ))}
      </div>
      <p className="sub">Updated {ago(updated, now)} · tap a team for its page</p>
      <div className="glass table-card">
        <div className="sd-row sd-head">
          <span className="sd-seed">#</span>
          <span>Team</span>
          <span className="sd-n">W-L</span>
          <span className="sd-n">GB</span>
          <span className="sd-n">L10</span>
          <span className="sd-n">Strk</span>
        </div>
        <motion.div key={conf} variants={listVariants} initial="hidden" animate="show">
          {c?.teams.map((t: StandingTeam, i: number) => (
            <motion.button key={t.abbr} variants={itemVariants} className={'sd-row sd-row--btn' + (i === 5 || i === 9 ? ' sd-cut' : '')} onClick={() => (tick(), openTeam(t.abbr))}>
              <span className="sd-seed">{t.seed ?? i + 1}</span>
              <span className="sd-team">
                <img className="team-logo" src={sizedLogo(t.logo) ?? teamLogo(t.abbr)} alt="" width={24} height={24} loading="lazy" />
                <span className="sd-name">{t.name}</span>
              </span>
              <span className="sd-n sd-wl">
                {t.wins}-{t.losses}
              </span>
              <span className="sd-n muted">{t.gb}</span>
              <span className="sd-n">{t.last10}</span>
              <span className={'sd-n streak ' + streakTone(t.streak)}>{t.streak}</span>
            </motion.button>
          ))}
        </motion.div>
      </div>
      <p className="sd-legend"><i /> Top 6 make the playoffs · 7–10 play-in</p>
    </>
  )
}
