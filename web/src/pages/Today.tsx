import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import type { BotAlert, NbaGame, NewsItem, Scoreboard } from '../types'
import { ago, klTime, num } from '../lib/time'
import { useNow } from '../lib/useNow'
import { useSession } from '../lib/useSession'
import { ageMinutes, freshnessLevel, healthProblems, isProblemAlert, stateClass, useBot } from '../lib/useBot'
import { useSnapshot } from './Nba'
import { teamLogo } from '../lib/logos'

const go = (tab: string) => () => {
  window.location.hash = '/' + tab
  window.scrollTo({ top: 0 })
}

const NEWS_COLS = 'id,category,source,title,url,summary,image_url,tags,published_at,also_sources'

type Attention = { key: string; level: 'warn' | 'crit' | 'info'; text: string; sub?: string; href?: string; tab?: string }

export default function TodayPage() {
  const now = useNow(30_000)
  const session = useSession()
  const bot = useBot(Boolean(session), 30)
  const [cyber, setCyber] = useState<NewsItem[]>([])
  const [cyberHot, setCyberHot] = useState<NewsItem[]>([])
  const [nbaNews, setNbaNews] = useState<NewsItem[]>([])
  const scores = useSnapshot<Scoreboard>('scoreboard')

  useEffect(() => {
    const since = new Date(Date.now() - 48 * 3600_000).toISOString()
    supabase
      .from('news_feed')
      .select(NEWS_COLS)
      .eq('category', 'cyber')
      .neq('source', 'CISA KEV')
      .order('published_at', { ascending: false })
      .limit(4)
      .then(({ data }) => setCyber((data as NewsItem[]) ?? []))
    supabase
      .from('news_feed')
      .select(NEWS_COLS)
      .eq('category', 'cyber')
      .or('tags.cs.{kev},tags.cs.{vendor}')
      .gte('published_at', since)
      .order('published_at', { ascending: false })
      .limit(3)
      .then(({ data }) => setCyberHot((data as NewsItem[]) ?? []))
    supabase
      .from('news_feed')
      .select(NEWS_COLS)
      .eq('category', 'nba')
      .overlaps('tags', ['trade', 'injury', 'milestone'])
      .order('published_at', { ascending: false })
      .limit(4)
      .then(({ data }) => setNbaNews((data as NewsItem[]) ?? []))
  }, [])

  // ----- Needs attention -----
  const attention: Attention[] = []
  const st = bot.status
  if (bot.allowed && st) {
    const lvl = freshnessLevel(ageMinutes(st.captured_at, now))
    if (lvl !== 'ok')
      attention.push({ key: 'stale', level: lvl, text: `Bot status is stale (${ago(st.captured_at, now)})`, sub: 'Server may have stopped sending', tab: 'bot' })
    for (const p of healthProblems(st.payload ?? {}, now))
      attention.push({ key: 'h:' + p, level: p.includes('fault') ? 'crit' : 'warn', text: p, tab: 'bot' })
  }
  const dayAgo = Date.now() - 24 * 3600_000
  bot.alerts
    .filter((a: BotAlert) => isProblemAlert(a) && Date.parse(a.sent_at) > dayAgo)
    .slice(0, 3)
    .forEach((a) =>
      attention.push({ key: 'a:' + a.id, level: a.severity === 'crit' ? 'crit' : 'warn', text: a.title, sub: ago(a.sent_at, now), tab: 'bot' }),
    )
  cyberHot.forEach((n) =>
    attention.push({
      key: 'c:' + n.id,
      level: 'info',
      text: n.title,
      sub: `${n.tags.includes('kev') ? 'CISA KEV' : n.source} · ${ago(n.published_at, now)}`,
      href: n.url,
    }),
  )

  const games = scores.data
    ? [...scores.data.today.games.filter((g) => g.state !== 'pre'), ...scores.data.yesterday.games.filter((g) => g.state === 'post')]
    : []
  const upcoming = scores.data?.today.games.filter((g) => g.state === 'pre') ?? []

  return (
    <>
      <header className="page-head page-head--brand">
        <div>
        <h1>Today</h1>
        <p className="sub">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kuala_Lumpur' })}</p>
        </div>
        <button className="home-brand" aria-label="Pulse: replay the opening" onClick={() => window.dispatchEvent(new Event('pulse:opening'))}>
          <img src="/icon-192.png" alt="" />
        </button>
      </header>

      <BotStrip session={Boolean(session)} bot={bot} now={now} />

      <section className="section">
        <div className="row-between">
          <h2 className="h2">Needs attention</h2>
        </div>
        {attention.length === 0 ? (
          <div className="quiet">✓ All quiet</div>
        ) : (
          <ul className="attn">
            {attention.map((a) => {
              const body = (
                <>
                  <span className={'attn-mark attn-mark--' + a.level}>{a.level === 'info' ? '◆' : '!'}</span>
                  <span className="attn-text">
                    <span className="attn-title">{a.text}</span>
                    {a.sub && <span className="attn-sub">{a.sub}</span>}
                  </span>
                </>
              )
              return (
                <li key={a.key} className={'attn-item attn-item--' + a.level}>
                  {a.href ? (
                    <a href={a.href} target="_blank" rel="noopener noreferrer">{body}</a>
                  ) : (
                    <button onClick={go(a.tab ?? 'bot')}>{body}</button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="section">
        <div className="row-between">
          <h2 className="h2">Cyber</h2>
          <button className="link" onClick={go('cyber')}>See all →</button>
        </div>
        <ul className="mini">
          {cyber.map((n) => (
            <li key={n.id}>
              <a href={n.url} target="_blank" rel="noopener noreferrer">
                <span className="mini-title">{n.title}</span>
                <span className="mini-sub">{n.source}{n.also_sources?.length ? ` +${new Set(n.also_sources).size}` : ''} · {ago(n.published_at, now)}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <div className="row-between">
          <h2 className="h2">NBA</h2>
          <button className="link" onClick={go('nba')}>See all →</button>
        </div>
        {games.length > 0 && (
          <ul className="score-rows">
            {games.slice(0, 6).map((g) => (
              <ScoreRow key={g.id} g={g} />
            ))}
          </ul>
        )}
        {games.length === 0 && upcoming.length > 0 && (
          <p className="sub">
            Next tip-off {klTime(upcoming[0].date)} KL · {upcoming.length} game{upcoming.length > 1 ? 's' : ''} today
          </p>
        )}
        <ul className="mini">
          {nbaNews.map((n) => (
            <li key={n.id}>
              <a href={n.url} target="_blank" rel="noopener noreferrer">
                <span className="mini-title">
                  {n.tags.filter((t) => ['trade', 'injury', 'milestone'].includes(t)).slice(0, 1).map((t) => (
                    <span key={t} className={'tag tag--' + t}>{t}</span>
                  ))}{' '}
                  {n.title}
                </span>
                <span className="mini-sub">{n.source}{n.also_sources?.length ? ` +${new Set(n.also_sources).size}` : ''} · {ago(n.published_at, now)}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function BotStrip({ session, bot, now }: { session: boolean; bot: ReturnType<typeof useBot>; now: number }) {
  if (!session)
    return (
      <button className="card strip strip--locked" onClick={go('bot')}>
        <span className="label">Trading bot</span>
        <span className="strip-main">Sign in to see bot status →</span>
      </button>
    )
  if (bot.allowed === false)
    return (
      <div className="card strip">
        <span className="label">Trading bot</span>
        <span className="strip-main muted">This account can't see bot data</span>
      </div>
    )
  const st = bot.status
  if (!st)
    return (
      <button className="card strip" onClick={go('bot')}>
        <span className="label">Trading bot</span>
        <span className="strip-main muted">{bot.loaded ? 'Waiting for the first status from the server' : 'Loading…'}</span>
      </button>
    )
  const p = st.payload ?? {}
  const lvl = freshnessLevel(ageMinutes(st.captured_at, now))
  const v = p.v2 ?? {}
  return (
    <button className={'card strip hero--' + lvl} onClick={go('bot')}>
      <div className="row-between">
        <span className={'fresh-inline fresh--' + lvl}>
          <span className="fresh-dot" />
          {lvl === 'ok' ? 'Live' : 'Stale'} · {ago(st.captured_at, now)}
        </span>
        <span className="label">USDJPY v2</span>
      </div>
      <div className="strip-row">
        <span className={'strip-state ' + stateClass(p.today?.state)}>{(p.today?.state ?? '—').replaceAll('_', ' ')}</span>
        <span className={'strip-r ' + ((v.cum_r ?? 0) >= 0 ? 'pos' : 'neg')}>{num(v.cum_r, 2, true)}R</span>
      </div>
      <div className="strip-meta">
        {v.trades ?? 0}/{v.target ?? 30} trades · {v.faults ?? 0} faults · cost {num(v.median_cost_ratio, 2)}
        {p.today?.open_r != null && <> · open {num(p.today.open_r, 2, true)}R</>}
      </div>
    </button>
  )
}

function ScoreRow({ g }: { g: NbaGame }) {
  const top = [g.away.top_scorer, g.home.top_scorer]
    .filter(Boolean)
    .sort((a, b) => (b!.pts ?? 0) - (a!.pts ?? 0))[0]
  return (
    <li className={'score-row' + (g.state === 'in' ? ' score-row--live' : '')}>
      <span className={'score-team' + (g.away.winner ? ' win' : '')}><img className="team-logo" src={g.away.logo ?? teamLogo(g.away.abbr)} alt="" width={20} height={20} loading="lazy" />{g.away.abbr}</span>
      <span className="mono">
        {g.away.score ?? '–'}–{g.home.score ?? '–'}
      </span>
      <span className={'score-team' + (g.home.winner ? ' win' : '')}><img className="team-logo" src={g.home.logo ?? teamLogo(g.home.abbr)} alt="" width={20} height={20} loading="lazy" />{g.home.abbr}</span>
      <span className="score-note">
        {g.state === 'in' ? <><span className="live-dot" /> {g.detail}</> : top ? `${top.name} ${top.pts}` : g.detail}
      </span>
    </li>
  )
}
