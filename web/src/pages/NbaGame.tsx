import { useState } from 'react'
import { motion } from 'motion/react'
import { CaretLeft } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { useNba, type GameDetail } from '../lib/nbaApi'
import { goBack, openTeam } from '../lib/route'
import { klTime } from '../lib/time'
import { Headshot, Leaders, QuarterTable, Score, logoOf } from '../components/nbaShared'
import { CountUp, EASE, Skeleton, fadeUp, press, tick } from '../components/motion'
import type { NbaSide } from '../types'

/** One game: score, quarters, leaders, team comparison and both box scores. Live games refresh every 15 s. */
export default function NbaGame({ id }: { id: string }) {
  const { data: g, error, loading } = useNba<GameDetail>(`type=game&id=${id}`, (d) => d.state === 'in')
  const [tab, setTab] = useState<'box' | 'team' | 'info'>('box')

  return (
    <>
      <BackBar title="Game" />
      {error && !g && <div className="banner banner--crit">Couldn't load this game: {error}</div>}
      {loading && !g && <Skeleton h={300} r={24} />}
      {g && (
        <>
          <GameHeader g={g} />
          <div className="seg seg--glass" role="tablist">
            {(
              [
                ['box', 'Box score'],
                ['team', 'Team stats'],
                ['info', 'Game info'],
              ] as const
            ).map(([k, label]) => (
              <motion.button key={k} role="tab" aria-selected={tab === k} className={'seg-btn' + (tab === k ? ' seg-btn--on' : '')} onClick={() => (tick(), setTab(k))} whileTap={{ scale: 0.94 }}>
                {tab === k && <motion.span layoutId="game-seg" className="seg-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
                {label}
              </motion.button>
            ))}
          </div>
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: EASE }}>
            {tab === 'box' && <BoxScores g={g} />}
            {tab === 'team' && <TeamCompare g={g} />}
            {tab === 'info' && <GameInfo g={g} />}
          </motion.div>
        </>
      )}
    </>
  )
}

export function BackBar({ title, right }: { title?: string; right?: React.ReactNode }) {
  return (
    <div className="backbar">
      <motion.button className="backbar-btn" onClick={() => (tick(), goBack())} aria-label="Back" {...press}>
        <CaretLeft size={20} weight="bold" />
        <span>Back</span>
      </motion.button>
      {title && <span className="backbar-title">{title}</span>}
      <span className="backbar-right">{right}</span>
    </div>
  )
}

function TeamButton({ s, done }: { s: NbaSide; done: boolean }) {
  return (
    <motion.button className={'hero-team hero-team--btn' + (done && !s.winner ? ' hero-team--lost' : '')} onClick={() => openTeam(s.abbr)} {...press}>
      <img className="team-logo" src={logoOf(s, 256)} alt="" width={62} height={62} />
      <div className="hero-abbr">{s.abbr}</div>
      <div className="small muted">{s.record ?? s.name}</div>
    </motion.button>
  )
}

function GameHeader({ g }: { g: GameDetail }) {
  const live = g.state === 'in'
  const done = g.state === 'post'
  const glow = (c: string | null | undefined, x: string) => (c ? `radial-gradient(circle at ${x} 30%, ${c}66, transparent 55%)` : '')
  const bg = [glow(g.away.color, '12%'), glow(g.home.color, '88%')].filter(Boolean).join(', ')
  return (
    <motion.div className={'glass glass--hero nba-hero' + (live ? ' nba-hero--live' : '')} {...fadeUp}>
      {bg && <span className="hero-glow" style={{ background: bg }} aria-hidden="true" />}
      <div className="row-between">
        {live ? <span className="live-badge">LIVE · {g.detail}</span> : <span className="final-badge">{g.detail || 'Scheduled'}</span>}
        <span className="small muted">{klTime(g.date)} KL</span>
      </div>
      <div className="hero-teams">
        <TeamButton s={g.away} done={done} />
        <div className="hero-score">
          {g.state === 'pre' ? (
            <div className="num" style={{ fontSize: 34 }}>{klTime(g.date)}</div>
          ) : (
            <div className="num">
              <span className={done && !g.away.winner ? 'dim' : ''}><Score value={g.away.score} big /></span>
              <span className="colon">:</span>
              <span className={done && !g.home.winner ? 'dim' : ''}><Score value={g.home.score} big /></span>
            </div>
          )}
          {g.series && <div className="small muted">{g.series}</div>}
        </div>
        <TeamButton s={g.home} done={done} />
      </div>
      {g.state !== 'pre' && <QuarterTable g={g} />}
      <Leaders g={g} />
      {g.headline && <p className="hero-headline">{g.headline}</p>}
    </motion.div>
  )
}

const KEY_COLS = ['MIN', 'PTS', 'REB', 'AST', 'FG', '3PT', 'FT', 'STL', 'BLK', 'TO', '+/-']

function BoxScores({ g }: { g: GameDetail }) {
  const [side, setSide] = useState(0)
  const order = [g.away.abbr, g.home.abbr]
  const teams = [...g.players].sort((a, b) => order.indexOf(a.abbr) - order.indexOf(b.abbr))
  const t = teams[side]
  if (!t) return <p className="empty">Box score appears once the game starts.</p>
  const idx = KEY_COLS.map((c) => t.labels.indexOf(c))
  const played = t.athletes.filter((a) => !a.dnp)
  const dnp = t.athletes.filter((a) => a.dnp)
  return (
    <>
      <div className="chips">
        {teams.map((tm, i) => (
          <motion.button key={tm.abbr} className={'chip' + (side === i ? ' chip--on' : '')} onClick={() => (tick(), setSide(i))} whileTap={{ scale: 0.94 }}>
            {side === i && <motion.span layoutId="box-chip" className="chip-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
            {tm.abbr}
          </motion.button>
        ))}
      </div>
      <div className="glass box-card">
        <div className="box-scroll">
          <table className="box">
            <thead>
              <tr>
                <th className="box-name">Player</th>
                {KEY_COLS.map((c, i) => idx[i] >= 0 && <th key={c}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {played.map((a, r) => (
                <tr key={a.id} className={r === 5 && played[0]?.starter ? 'box-bench' : ''}>
                  <td className="box-name">
                    <span className="box-player">
                      <Headshot href={a.headshot} team={t.abbr} size={28} />
                      <span>
                        <b>{a.short}</b>
                        <em>{[a.pos, a.starter ? 'Starter' : null].filter(Boolean).join(' · ')}</em>
                      </span>
                    </span>
                  </td>
                  {KEY_COLS.map((c, i) => idx[i] >= 0 && <td key={c} className={c === 'PTS' ? 'box-pts' : ''}>{a.stats[idx[i]] ?? '–'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {dnp.length > 0 && (
          <p className="box-dnp">
            Did not play: {dnp.map((a) => `${a.short}${a.reason ? ` (${a.reason.toLowerCase()})` : ''}`).join(', ')}
          </p>
        )}
      </div>
    </>
  )
}

const COMPARE: { name: string; label: string; pct?: boolean; lowerBetter?: boolean }[] = [
  { name: 'fieldGoalPct', label: 'Field goal %', pct: true },
  { name: 'threePointFieldGoalPct', label: '3-point %', pct: true },
  { name: 'freeThrowPct', label: 'Free throw %', pct: true },
  { name: 'totalRebounds', label: 'Rebounds' },
  { name: 'assists', label: 'Assists' },
  { name: 'steals', label: 'Steals' },
  { name: 'blocks', label: 'Blocks' },
  { name: 'turnovers', label: 'Turnovers', lowerBetter: true },
  { name: 'pointsInPaint', label: 'Points in paint' },
  { name: 'fastBreakPoints', label: 'Fast break points' },
  { name: 'largestLead', label: 'Largest lead' },
]

function TeamCompare({ g }: { g: GameDetail }) {
  const a = g.teamStats.find((t) => t.abbr === g.away.abbr)
  const h = g.teamStats.find((t) => t.abbr === g.home.abbr)
  if (!a || !h) return <p className="empty">Team stats appear once the game starts.</p>
  const val = (t: typeof a, n: string) => t.stats.find((s) => s.name === n)?.value
  return (
    <div className="glass cmp-card">
      <div className="cmp-head">
        <span><img className="team-logo" src={logoOf(g.away)} alt="" width={26} height={26} />{g.away.abbr}</span>
        <span>{g.home.abbr}<img className="team-logo" src={logoOf(g.home)} alt="" width={26} height={26} /></span>
      </div>
      {COMPARE.map((c) => {
        const av = val(a, c.name)
        const hv = val(h, c.name)
        if (av == null || hv == null) return null
        const an = parseFloat(av)
        const hn = parseFloat(hv)
        const total = an + hn || 1
        const aBetter = c.lowerBetter ? an < hn : an > hn
        const hBetter = c.lowerBetter ? hn < an : hn > an
        return (
          <div key={c.name} className="cmp-row">
            <div className="cmp-vals">
              <span className={'num' + (aBetter ? ' cmp-win' : '')}>{av}{c.pct ? '%' : ''}</span>
              <span className="cmp-label">{c.label}</span>
              <span className={'num' + (hBetter ? ' cmp-win' : '')}>{hv}{c.pct ? '%' : ''}</span>
            </div>
            <div className="cmp-bar">
              <motion.span className={'cmp-a' + (aBetter ? ' on' : '')} initial={{ width: 0 }} animate={{ width: `${(an / total) * 100}%` }} transition={{ duration: 0.6, ease: EASE }} />
              <motion.span className={'cmp-h' + (hBetter ? ' on' : '')} initial={{ width: 0 }} animate={{ width: `${(hn / total) * 100}%` }} transition={{ duration: 0.6, ease: EASE }} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function GameInfo({ g }: { g: GameDetail }) {
  const rows: [string, React.ReactNode][] = [
    ['Tip-off', `${new Date(g.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' })} · ${klTime(g.date)} KL`],
    ['Arena', [g.venue, g.city].filter(Boolean).join(', ') || '–'],
    ['Attendance', g.attendance ? <CountUp value={Number(g.attendance)} /> : '–'],
  ]
  return (
    <>
      <div className="glass info-card">
        {rows.map(([k, v]) => (
          <div key={k} className="info-row">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      {g.recap && (
        <div className="glass info-card" style={{ marginTop: 12 }}>
          <div className="kicker">Recap</div>
          <p className="info-recap">{g.recap}</p>
        </div>
      )}
    </>
  )
}
