import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { useNba, type RosterPlayer, type TeamGame, type TeamPageData } from '../lib/nbaApi'
import { openGame, openTeam } from '../lib/route'
import { klTime } from '../lib/time'
import { useNow } from '../lib/useNow'
import { sizedLogo, teamLogo } from '../lib/logos'
import { supabase } from '../supabase'
import type { Injuries, NewsItem, Standings } from '../types'
import { BackBar } from './NbaGame'
import { Headshot, Section, availability, returnLabel, useSnapshot } from '../components/nbaShared'
import StoryList, { StorySkeleton } from '../components/StoryList'
import { CountUp, EASE, Skeleton, fadeUp, itemVariants, listVariants, press, tick } from '../components/motion'

type Tab = 'games' | 'roster' | 'injuries' | 'news'

/** A team: record, standing, form, results and schedule, roster, injuries and news. */
export default function NbaTeam({ abbr }: { abbr: string }) {
  const { data: t, error, loading } = useNba<TeamPageData>(`type=team&team=${abbr}`, (d) => d.games.some((g) => g.state === 'in'), 30_000)
  const standings = useSnapshot<Standings>('standings').data
  const injuries = useSnapshot<Injuries>('injuries').data
  const [tab, setTab] = useState<Tab>('games')
  useEffect(() => setTab('games'), [abbr])

  const seat = useMemo(() => {
    for (const c of standings?.conferences ?? []) {
      const i = c.teams.findIndex((x) => x.abbr.toLowerCase() === abbr)
      if (i >= 0) return { conf: c.name.replace(' Conference', ''), seed: c.teams[i].seed ?? i + 1, row: c.teams[i] }
    }
    return null
  }, [standings, abbr])
  const teamInjuries = (injuries?.players ?? []).filter((p) => p.team.toLowerCase() === abbr)

  return (
    <>
      <BackBar title={t?.short ?? abbr.toUpperCase()} />
      {error && !t && <div className="banner banner--crit">Couldn't load this team: {error}</div>}
      {loading && !t && <Skeleton h={260} r={24} />}
      {t && (
        <>
          <TeamHeader t={t} seat={seat} />
          <div className="seg seg--glass" role="tablist">
            {(
              [
                ['games', 'Games'],
                ['roster', 'Roster'],
                ['injuries', `Injuries${teamInjuries.length ? ` · ${teamInjuries.length}` : ''}`],
                ['news', 'News'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <motion.button key={k} role="tab" aria-selected={tab === k} className={'seg-btn' + (tab === k ? ' seg-btn--on' : '')} onClick={() => (tick(), setTab(k))} whileTap={{ scale: 0.94 }}>
                {tab === k && <motion.span layoutId="team-seg" className="seg-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
                {label}
              </motion.button>
            ))}
          </div>
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: EASE }}>
            {tab === 'games' && <TeamGames games={t.games} />}
            {tab === 'roster' && <Roster t={t} injured={new Map(teamInjuries.map((i) => [i.player, availability(i)]))} />}
            {tab === 'injuries' && <TeamInjuries list={teamInjuries} />}
            {tab === 'news' && <TeamNews t={t} />}
          </motion.div>
        </>
      )}
    </>
  )
}

function TeamHeader({ t, seat }: { t: TeamPageData; seat: { conf: string; seed: number; row: { streak: string; last10: string } } | null }) {
  const c = t.color ?? '#0E7490'
  const [w, l] = (t.record ?? '0-0').split('-').map(Number)
  const diff = t.diff != null ? Number(t.diff) : null
  return (
    <motion.div className="glass glass--hero team-hero" {...fadeUp}>
      <span className="hero-glow" style={{ background: `radial-gradient(circle at 18% 20%, ${c}88, transparent 55%), radial-gradient(circle at 90% 90%, ${t.alt ? t.alt + '44' : 'transparent'}, transparent 60%)` }} aria-hidden="true" />
      <div className="team-top">
        <img className="team-logo team-logo--xl" src={sizedLogo(t.logo, 256) ?? teamLogo(t.abbr, 256)} alt="" width={84} height={84} />
        <div style={{ minWidth: 0 }}>
          <div className="kicker">{t.location}</div>
          <h1 className="team-name">{t.short}</h1>
          <div className="small muted">
            {seat ? `${ordinal(seat.seed)} in the ${seat.conf}` : t.season}
            {t.coach ? ` · Coach ${t.coach}` : ''}
          </div>
        </div>
      </div>
      <div className="team-record">
        <div className="num team-wl">
          <CountUp value={w} />
          <span className="colon">–</span>
          <CountUp value={l} />
        </div>
        <div className="team-chips">
          {seat?.row.streak && <span className={'pill ' + (seat.row.streak.startsWith('W') ? 'pill--prob' : 'pill--out')}>{seat.row.streak}</span>}
          {seat?.row.last10 && <span className="pill pill--dtd">Last 10 · {seat.row.last10}</span>}
        </div>
      </div>
      <div className="team-tiles">
        <Tile label="Home" value={t.home ?? '–'} />
        <Tile label="Road" value={t.road ?? '–'} />
        <Tile label="Points / game" value={t.ppg ? Number(t.ppg).toFixed(1) : '–'} />
        <Tile label="Allowed" value={t.oppg ? Number(t.oppg).toFixed(1) : '–'} />
        <Tile label="Margin" value={diff == null ? '–' : `${diff > 0 ? '+' : ''}${diff.toFixed(1)}`} tone={diff == null ? '' : diff >= 0 ? 'pos' : 'neg'} />
      </div>
    </motion.div>
  )
}

function Tile({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="team-tile">
      <span className={'num' + (tone ? ` tone-${tone}` : '')}>{value}</span>
      <span>{label}</span>
    </div>
  )
}

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`

function TeamGames({ games }: { games: TeamGame[] }) {
  const done = games.filter((g) => g.state === 'post').sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const live = games.filter((g) => g.state === 'in')
  const next = games.filter((g) => g.state === 'pre').sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
  const [showAll, setShowAll] = useState(false)
  const form = done.slice(0, 5).reverse()
  return (
    <>
      {form.length > 0 && (
        <div className="form-row">
          <span className="small muted">Last {form.length}</span>
          {form.map((g) => (
            <motion.button key={g.id} className={'form-dot ' + (g.win ? 'form-w' : 'form-l')} onClick={() => openGame(g.id)} {...press}>
              {g.win ? 'W' : 'L'}
            </motion.button>
          ))}
        </div>
      )}
      {live.length > 0 && (
        <Section title="Live">
          <GameRows games={live} />
        </Section>
      )}
      {next.length > 0 && (
        <Section title="Up next">
          <GameRows games={next.slice(0, 3)} />
        </Section>
      )}
      <Section title="Results" note={`${done.length} played`}>
        <GameRows games={showAll ? done : done.slice(0, 10)} />
        {done.length > 10 && !showAll && (
          <motion.button className="btn btn--ghost more" onClick={() => setShowAll(true)} {...press}>
            All {done.length} results
          </motion.button>
        )}
      </Section>
      {next.length > 3 && (
        <Section title="Schedule">
          <GameRows games={next.slice(3, 13)} />
        </Section>
      )}
    </>
  )
}

function GameRows({ games }: { games: TeamGame[] }) {
  return (
    <motion.ul className="glass story-panel tg-list" variants={listVariants} initial="hidden" animate="show">
      {games.map((g) => (
        <motion.li key={g.id} variants={itemVariants}>
          <motion.button className="tg-row" onClick={() => openGame(g.id)} {...press}>
            <span className="tg-date">
              {new Date(g.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' })}
              <em>{new Date(g.date).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'Asia/Kuala_Lumpur' })}</em>
            </span>
            <span
              className="tg-opp"
              onClick={(e) => {
                e.stopPropagation()
                if (g.opp.abbr) openTeam(g.opp.abbr)
              }}
            >
              <span className="muted small">{g.home ? 'vs' : '@'}</span>
              <img className="team-logo" src={sizedLogo(g.opp.logo) ?? teamLogo(g.opp.abbr)} alt="" width={28} height={28} loading="lazy" />
              <b>{g.opp.name || g.opp.abbr}</b>
            </span>
            {g.state === 'post' ? (
              <span className="tg-res">
                <span className={'tg-wl ' + (g.win ? 'tg-w' : 'tg-l')}>{g.win ? 'W' : 'L'}</span>
                <span className="num">
                  {g.us}–{g.them}
                </span>
              </span>
            ) : g.state === 'in' ? (
              <span className="tg-res">
                <span className="live-dot" />
                <span className="num">
                  {g.us ?? 0}–{g.them ?? 0}
                </span>
              </span>
            ) : (
              <span className="tg-res tg-time">
                <span className="num">{klTime(g.date)}</span>
                {g.broadcast && <em>{g.broadcast}</em>}
              </span>
            )}
          </motion.button>
        </motion.li>
      ))}
    </motion.ul>
  )
}

function Roster({ t, injured }: { t: TeamPageData; injured: Map<string, { label: string; tone: string }> }) {
  const players = [...t.players].sort((a, b) => Number(a.jersey ?? 99) - Number(b.jersey ?? 99))
  return (
    <motion.ul className="glass story-panel roster" variants={listVariants} initial="hidden" animate="show">
      {players.map((p: RosterPlayer) => {
        const inj = injured.get(p.name)
        return (
          <motion.li key={p.id} variants={itemVariants} className="rs-row">
            <span className="rs-num num">{p.jersey ?? '–'}</span>
            <Headshot href={p.headshot} team={t.abbr} size={44} />
            <span className="rs-body">
              <span className="rs-top">
                <b>{p.name}</b>
                {inj && <span className={`pill pill--${inj.tone}`}>{inj.label}</span>}
              </span>
              <span className="rs-meta">{[p.pos, p.age ? `${p.age} yrs` : null, p.height, p.weight, p.exp != null ? (p.exp === 0 ? 'Rookie' : `${p.exp} yr${p.exp > 1 ? 's' : ''} in NBA`) : null].filter(Boolean).join(' · ')}</span>
              {p.college && <span className="rs-col">{p.college}</span>}
            </span>
          </motion.li>
        )
      })}
    </motion.ul>
  )
}

function TeamInjuries({ list }: { list: Injuries['players'] }) {
  const now = useNow()
  if (!list.length) return <p className="empty">No one on the injury report. Full squad available.</p>
  return (
    <motion.ul className="glass story-panel inj-list" variants={listVariants} initial="hidden" animate="show">
      {list.map((i) => {
        const a = availability(i)
        const back = returnLabel(i, now)
        return (
          <motion.li key={i.id} variants={itemVariants} className="inj">
            <div className="inj-row">
              <span className="inj-face">
                <Headshot href={i.headshot} team={i.team} size={48} />
              </span>
              <span className="inj-body">
                <span className="inj-top">
                  <span className="inj-name">{i.player}</span>
                  <span className={`pill pill--${a.tone}`}>{a.label}</span>
                </span>
                <span className="inj-meta">{[i.pos, i.injury, i.detail?.toLowerCase()].filter(Boolean).join(' · ')}</span>
                {back && <span className="inj-back">{back}</span>}
                {i.note && <span className="inj-note inj-note--open">{i.note}</span>}
              </span>
            </div>
          </motion.li>
        )
      })}
    </motion.ul>
  )
}

function TeamNews({ t }: { t: TeamPageData }) {
  const now = useNow()
  const [items, setItems] = useState<NewsItem[] | null>(null)
  useEffect(() => {
    const word = t.short.replace(/[%_]/g, '')
    supabase
      .from('news_feed')
      .select('id,category,source,title,url,summary,tags,published_at,also_sources')
      .eq('category', 'nba')
      .or(`title.ilike.%${word}%,summary.ilike.%${word}%`)
      .order('published_at', { ascending: false })
      .limit(30)
      .then(({ data }) => setItems((data as NewsItem[]) ?? []))
  }, [t.short])
  if (!items) return <StorySkeleton rows={4} />
  if (!items.length) return <p className="empty">No recent stories about the {t.short}.</p>
  return (
    <StoryList
      items={items}
      now={now}
      kicker={(tags) => {
        const k = ['trade', 'injury', 'milestone', 'signing', 'streak', 'result'].find((x) => tags.includes(x))
        return k ? { text: { trade: 'Trade', injury: 'Injury', milestone: 'Career high', signing: 'Signing', streak: 'Streak', result: 'Result' }[k]!, danger: false } : null
      }}
    />
  )
}
