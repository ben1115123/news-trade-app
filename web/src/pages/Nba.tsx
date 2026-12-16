import { useEffect, useState } from 'react'
import NewsList from '../components/NewsList'
import { teamLogo } from '../lib/logos'
import { supabase } from '../supabase'
import type { NbaGame, Scoreboard, Standings } from '../types'
import { ago, klTime } from '../lib/time'
import { useNow } from '../lib/useNow'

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

type View = 'news' | 'scores' | 'standings'

export default function NbaPage() {
  const [view, setView] = useState<View>('news')
  return (
    <>
      <header className="page-head">
        <h1>NBA</h1>
        <div className="seg" role="tablist">
          {(['news', 'scores', 'standings'] as View[]).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              className={'seg-btn' + (view === v ? ' seg-btn--on' : '')}
              onClick={() => setView(v)}
            >
              {v[0].toUpperCase() + v.slice(1)}
            </button>
          ))}
        </div>
      </header>
      {view === 'news' && <NewsList category="nba" filters={FILTERS} />}
      {view === 'scores' && <Scores />}
      {view === 'standings' && <StandingsView />}
    </>
  )
}

export function useSnapshot<T>(kind: 'scoreboard' | 'standings') {
  const [data, setData] = useState<T | null>(null)
  const [updated, setUpdated] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    supabase
      .from('nba_snapshot')
      .select('data,updated_at')
      .eq('kind', kind)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setError(error.message)
        else if (data) {
          setData(data.data as T)
          setUpdated(data.updated_at as string)
        }
      })
  }, [kind])
  return { data, updated, error }
}

function Scores() {
  const now = useNow()
  const { data, updated, error } = useSnapshot<Scoreboard>('scoreboard')
  if (error) return <div className="banner banner--crit">{error}</div>
  if (!data) return <p className="empty">Loading…</p>
  const fmt = (d: string) => `${d.slice(6, 8)}/${d.slice(4, 6)}`
  return (
    <>
      <p className="sub">Updated {ago(updated, now)} · dates are US Eastern</p>
      {[
        { title: `Today · ${fmt(data.today.date)}`, games: data.today.games },
        { title: `Yesterday · ${fmt(data.yesterday.date)}`, games: data.yesterday.games },
      ].map((s) => (
        <section key={s.title} className="section">
          <h2 className="h2">{s.title}</h2>
          {s.games.length === 0 ? (
            <p className="empty">No games.</p>
          ) : (
            <ul className="games">
              {s.games.map((g) => (
                <GameCard key={g.id} g={g} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  )
}

function GameCard({ g }: { g: NbaGame }) {
  const live = g.state === 'in'
  const done = g.state === 'post'
  const row = (side: NbaGame['home']) => (
    <div className={'game-row' + (done && side.winner ? ' game-row--win' : '')}>
      <img className="team-logo" src={side.logo ?? teamLogo(side.abbr)} alt="" width={28} height={28} loading="lazy" decoding="async" />
      <span className="game-team">{side.name}</span>
      <span className="game-rec">{side.record}</span>
      <span className="game-score">{g.state === 'pre' ? '' : side.score}</span>
    </div>
  )
  const scorers = [g.away.top_scorer, g.home.top_scorer].filter(Boolean) as { name: string; pts: number }[]
  return (
    <li className={'game' + (live ? ' game--live' : '')}>
      <div className="game-status">
        {live && <span className="live-dot" />}
        {g.state === 'pre' ? `${klTime(g.date)} KL` : g.detail}
        {g.broadcast && g.state === 'pre' && <span className="muted"> · {g.broadcast}</span>}
      </div>
      {row(g.away)}
      {row(g.home)}
      {done && scorers.length > 0 && (
        <div className="game-foot">Top: {scorers.map((s) => `${s.name} ${s.pts}`).join(' · ')}</div>
      )}
      {g.headline && <p className="game-headline">{g.headline}</p>}
    </li>
  )
}

function StandingsView() {
  const now = useNow()
  const { data, updated, error } = useSnapshot<Standings>('standings')
  const [conf, setConf] = useState(0)
  if (error) return <div className="banner banner--crit">{error}</div>
  if (!data) return <p className="empty">Loading…</p>
  const c = data.conferences[conf]
  const streakClass = (s: string) => {
    const n = parseInt(s.slice(1), 10)
    if (s.startsWith('W') && n >= 3) return 'hot'
    if (s.startsWith('L') && n >= 3) return 'cold'
    return ''
  }
  return (
    <>
      <div className="chips">
        {data.conferences.map((x, i) => (
          <button key={x.name} className={'chip' + (conf === i ? ' chip--on' : '')} onClick={() => setConf(i)}>
            {x.name.replace(' Conference', '')}
          </button>
        ))}
      </div>
      <p className="sub">Updated {ago(updated, now)} · 🔥 3+ win streak · 🧊 3+ losing streak</p>
      <table className="table standings">
        <thead>
          <tr>
            <th>#</th>
            <th className="left">Team</th>
            <th>W-L</th>
            <th>GB</th>
            <th>L10</th>
            <th>Strk</th>
          </tr>
        </thead>
        <tbody>
          {c?.teams.map((t, i) => (
            <tr key={t.abbr} className={i === 5 || i === 9 ? 'cutline' : ''}>
              <td className="muted">{t.seed ?? i + 1}</td>
              <td className="left team-cell">
                <img className="team-logo" src={t.logo ?? teamLogo(t.abbr)} alt="" width={20} height={20} loading="lazy" decoding="async" />
                {t.name}
              </td>
              <td>
                {t.wins}-{t.losses}
              </td>
              <td className="muted">{t.gb}</td>
              <td>{t.last10}</td>
              <td className={'streak ' + streakClass(t.streak)}>
                {t.streak}
                {streakClass(t.streak) === 'hot' ? ' 🔥' : streakClass(t.streak) === 'cold' ? ' 🧊' : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sub">Lines mark the playoff (top 6) and play-in (7–10) cut-offs.</p>
    </>
  )
}
