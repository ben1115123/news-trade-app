import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight'
import { CheckCircle } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { LockSimple } from '@phosphor-icons/react/dist/csr/LockSimple'
import { WarningCircle } from '@phosphor-icons/react/dist/csr/WarningCircle'
import { supabase } from '../supabase'
import type { BotAlert, NbaGame, NewsItem, Scoreboard } from '../types'
import { ago, klTime, num } from '../lib/time'
import { useNow } from '../lib/useNow'
import { useSession } from '../lib/useSession'
import { fxClosed } from '../lib/marketHours'
import { ageMinutes, freshnessLevel, healthIssues, stateClass, useBot } from '../lib/useBot'
import { alertText, clearedAt, needsAttention } from '../lib/botEvents'
import { klDay, logoOf, Score, Section, useSnapshot } from '../components/nbaShared'
import { kicker as cyberKicker, parseKev } from '../lib/cyber'
import { nbaKicker } from '../lib/nbaKicker'
import { recall, remember } from '../lib/cache'
import StoryList, { StorySkeleton } from '../components/StoryList'
import { LogoTile } from '../components/Logo'
import { companyFor } from '../lib/companies'
import { openGame } from '../lib/route'
import { codeText, fin, layoutOf, plural, stopLabel, strategyName, unreviewed } from '../lib/strategies'
import { EASE, fadeUp, itemVariants, listVariants, press, tick } from '../components/motion'

const go = (tab: string) => () => {
  tick()
  window.location.hash = '/' + tab
  window.scrollTo({ top: 0 })
}
const NEWS_COLS = 'id,category,source,title,url,summary,tags,published_at,also_sources'
const KL = 'Asia/Kuala_Lumpur'

type Attention = { key: string; level: 'warn' | 'crit'; text: string; sub?: string }

/**
 * Home: one glance at everything. Greeting, anything that needs Ben (bot problems only),
 * the bot, tonight's NBA, the cyber story everyone is running, and the NBA headlines.
 */
export default function TodayPage() {
  const now = useNow(30_000)
  const session = useSession()
  const bot = useBot(Boolean(session), 30)
  const [cyber, setCyber] = useState<NewsItem[] | null>(() => recall('home:cyber') ?? null)
  const [kev, setKev] = useState<NewsItem | null>(() => recall('home:kev') ?? null)
  const [nbaNews, setNbaNews] = useState<NewsItem[] | null>(() => recall('home:nba') ?? null)
  const scores = useSnapshot<Scoreboard>('scoreboard')

  useEffect(() => {
    const since = new Date(Date.now() - 72 * 3600_000).toISOString()
    supabase
      .from('news_feed')
      .select(NEWS_COLS)
      .eq('category', 'cyber')
      .neq('source', 'CISA KEV')
      .gte('published_at', since)
      .order('published_at', { ascending: false })
      .limit(40)
      .then(({ data }) => (data ? setCyber(remember('home:cyber', data as NewsItem[])) : setCyber((c) => c ?? [])))
    supabase
      .from('news_feed')
      .select(NEWS_COLS)
      .eq('category', 'cyber')
      .eq('source', 'CISA KEV')
      .gte('published_at', since)
      .order('published_at', { ascending: false })
      .limit(1)
      .then(({ data }) => data && setKev(remember('home:kev', (data as NewsItem[])[0] ?? null)))
    supabase
      .from('news_feed')
      .select(NEWS_COLS)
      .eq('category', 'nba')
      .overlaps('tags', ['trade', 'injury', 'milestone', 'signing', 'streak'])
      .order('published_at', { ascending: false })
      .limit(4)
      .then(({ data }) => (data ? setNbaNews(remember('home:nba', data as NewsItem[])) : setNbaNews((c) => c ?? [])))
  }, [])

  // Only the bot can "need" Ben; news has its own cards. Red alerts only, and not once cleared.
  const attention: Attention[] = []
  const cleared = clearedAt(bot.alerts)
  const st = bot.status
  // A failed check must never read as "all quiet".
  if (session && bot.error) attention.push({ key: 'offline', level: 'warn', text: 'Couldn’t reach the bot data', sub: st ? 'Showing the last update. Trying again…' : 'Trying again…' })
  if (bot.allowed && st) {
    const lvl = freshnessLevel(ageMinutes(st.captured_at, now))
    if (lvl !== 'ok') attention.push({ key: 'stale', level: lvl, text: `Bot status is stale`, sub: `Last heard ${ago(st.captured_at, now)} — the server may have stopped sending` })
    for (const i of healthIssues(st.payload ?? {}, now)) attention.push({ key: 'h:' + i.text, level: i.level, text: i.text })
  }
  bot.alerts
    .filter((a: BotAlert) => needsAttention(a, cleared) && Date.parse(a.sent_at) > now - 24 * 3600_000)
    .slice(0, 3)
    .forEach((a) => attention.push({ key: 'a:' + a.id, level: a.severity === 'crit' ? 'crit' : 'warn', text: alertText(a), sub: ago(a.sent_at, now) }))

  const hour = Number(new Date(now).toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: KL }))
  const hello = hour < 5 ? 'Late night' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening'

  return (
    <>
      <motion.header className="home-head" {...fadeUp}>
        <div>
          <div className="home-date">{new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: KL })}</div>
          <h1 className="home-hello">{hello}, Ben</h1>
        </div>
        <motion.button className="home-brand" aria-label="Pulse: replay the opening" onClick={() => window.dispatchEvent(new Event('pulse:opening'))} {...press}>
          <img src="/icon-192.png" alt="" />
        </motion.button>
      </motion.header>

      {session && bot.loaded && (st || bot.error) && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }}>
          {attention.length === 0 ? (
            <div className="home-quiet">
              <CheckCircle size={18} weight="fill" />
              Nothing needs you right now
            </div>
          ) : (
            <motion.ul className={'glass home-attn ' + (layoutOf(bot.status?.payload).v3 && !attention.some((x) => x.level === 'crit') ? 'glass--amber' : 'glass--danger')} variants={listVariants} initial="hidden" animate="show">
              {attention.map((a) => (
                <motion.li key={a.key} variants={itemVariants}>
                  <motion.button className="home-attn-row" onClick={go('bot')} {...press}>
                    <WarningCircle size={22} weight="fill" className={'attn-ic attn-ic--' + a.level} />
                    <span>
                      <b>{a.text}</b>
                      {a.sub && <em>{a.sub}</em>}
                    </span>
                    <CaretRight size={14} weight="bold" className="muted" />
                  </motion.button>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </motion.div>
      )}

      <BotCard session={Boolean(session)} bot={bot} now={now} />
      <NbaCard scores={scores} now={now} />
      <CyberCard items={cyber} kev={kev} now={now} />

      <Section title="NBA headlines" action={<button className="link" onClick={go('nba')}>NBA <CaretRight size={12} weight="bold" /></button>}>
        {nbaNews ? nbaNews.length ? <StoryList items={nbaNews} now={now} kicker={nbaKicker} grouped={false} /> : <p className="empty">No headlines yet.</p> : <StorySkeleton rows={3} />}
      </Section>
    </>
  )
}

function BotCard({ session, bot, now }: { session: boolean; bot: ReturnType<typeof useBot>; now: number }) {
  const head = (right: React.ReactNode) => (
    <div className="row-between">
      <span className="kicker">Trading bot</span>
      {right}
    </div>
  )
  if (!session)
    return (
      <motion.button className="glass home-card home-bot" onClick={go('bot')} {...fadeUp} {...press}>
        {head(<LockSimple size={16} weight="bold" className="muted" />)}
        <div className="home-bot-main">Sign in to see the bot</div>
        <div className="small muted">Status and alerts stay behind your login.</div>
      </motion.button>
    )
  if (bot.allowed === false)
    return (
      <div className="glass home-card home-bot">
        {head(null)}
        <div className="home-bot-main muted">This account can't see bot data</div>
      </div>
    )
  const st = bot.status
  if (!st)
    return (
      <motion.button className="glass home-card home-bot" onClick={go('bot')} {...fadeUp} {...press}>
        {head(<span className="home-wait"><span className="home-wait-dot" />Waiting</span>)}
        <div className="home-bot-main">{bot.error ? 'Couldn’t load the bot status' : bot.loaded ? 'No status from the server yet' : 'Loading…'}</div>
        <div className="small muted">Shows here as soon as the server starts sending. Telegram alerts carry on as normal.</div>
      </motion.button>
    )
  const p = st.payload ?? {}
  const lvl = freshnessLevel(ageMinutes(st.captured_at, now))
  const { v3, active: list, main, finished } = layoutOf(p)
  const fresh = head(
    <span className={'fresh-inline fresh--' + lvl}>
      <span className="fresh-dot" />
      {lvl === 'ok' ? 'Live' : 'Stale'} · {ago(st.captured_at, now)}
    </span>,
  )
  if (v3 && main) {
    const trades = fin(main.trades)
    const target = fin(main.target)
    const cum = fin(main.cum_r)
    const cost = fin(main.median_cost_ratio)
    const state = main.today?.state
    const faults = fin(main.faults) ?? unreviewed(main)
    return (
      <motion.button className={'glass home-card home-bot home-bot--' + lvl} onClick={go('bot')} {...fadeUp} {...press}>
        {fresh}
        <div className="home-bot-row">
          <div>
            <div className="small muted">{strategyName(main)} · today</div>
            <div className={'home-bot-state home-bot-state--v3 ' + (unreviewed(main) > 0 || stateClass(state) !== 'state--fault' ? stateClass(state) : 'state--idle')}>
              {state ? codeText(state) ?? state.charAt(0) + state.slice(1).toLowerCase().replaceAll('_', ' ') : fxClosed(now) ? 'Market closed' : 'No day status'}
            </div>
          </div>
          {cum != null && <div className={'home-bot-r num ' + (cum > 0 ? 'tone-pos' : cum < 0 ? 'tone-neg' : '')}>{num(cum, 2, true)}R</div>}
        </div>
        <div className="home-bot-meta">
          {trades != null && <span>{target != null ? `${trades}/${target}` : trades} trades</span>}
          {main.r_stop_hit === true && <span className="chip-red">{stopLabel(main)} hit</span>}
          {(faults > 0 || fin(main.faults) != null) && <span className={unreviewed(main) > 0 ? 'chip-red' : ''}>{unreviewed(main) >= faults && faults > 0 ? plural(faults, 'unreviewed fault') : `${plural(faults, 'fault')}${unreviewed(main) > 0 ? `, ${unreviewed(main)} unreviewed` : ''}`}</span>}
          {main.incidents_amber === true && <span className="chip-amber">{fin(main.incidents) != null ? plural(main.incidents!, 'incident') : 'Incidents'}</span>}
          {cost != null && <span>cost {num(cost, 2)}</span>}
          {main.today?.open_r != null && <span>open {num(main.today.open_r, 2, true)}R</span>}
        </div>
        {finished.map((s) => (
          <div key={s.id} className="home-finished">
            <span>{strategyName(s)} · Finished</span>
            <span>{[fin(s.trades) != null ? plural(s.trades!, 'trade') : null, fin(s.cum_r) != null ? `${num(s.cum_r, 2, true)}R` : null].filter(Boolean).join(' · ')}</span>
          </div>
        ))}
      </motion.button>
    )
  }
  if (list.length > 1)
    return (
      <motion.button className={'glass home-card home-bot home-bot--' + lvl} onClick={go('bot')} {...fadeUp} {...press}>
        {fresh}
        <ul className="home-strats">
          {list.slice(0, 4).map((s) => (
            <li key={s.id}>
              <span className="home-strat-name">
                <b>{strategyName(s)}</b>
                <em>{s.trades ?? 0}/{s.target ?? 30} trades{(s.faults ?? 0) > 0 ? ` · ${s.faults} fault${(s.faults ?? 0) > 1 ? 's' : ''}` : ''}</em>
              </span>
              <span className={'home-strat-state ' + stateClass(s.today?.state)}>{s.today?.state ? s.today.state.replaceAll('_', ' ').toLowerCase() : fxClosed(now) ? 'market closed' : '—'}</span>
              <b className={'num ' + ((s.cum_r ?? 0) >= 0 ? 'tone-pos' : 'tone-neg')}>{num(s.cum_r, 2, true)}R</b>
            </li>
          ))}
        </ul>
        {list.length > 4 && <div className="small muted">+{list.length - 4} more</div>}
      </motion.button>
    )
  const v = main ?? { id: 'v2' }
  const r = v.cum_r ?? 0
  return (
    <motion.button className={'glass home-card home-bot home-bot--' + lvl} onClick={go('bot')} {...fadeUp} {...press}>
      {fresh}
      <div className="home-bot-row">
        <div>
          <div className="small muted">{strategyName(v)} · today</div>
          <div className={'home-bot-state ' + stateClass(v.today?.state)}>{v.today?.state ? v.today.state.replaceAll('_', ' ') : fxClosed(now) ? 'Market closed' : '—'}</div>
        </div>
        <div className={'home-bot-r num ' + (r >= 0 ? 'tone-pos' : 'tone-neg')}>{num(v.cum_r, 2, true)}R</div>
      </div>
      <div className="home-bot-meta">
        <span>{v.trades ?? 0}/{v.target ?? 30} trades</span>
        <span>{v.faults ?? 0} faults</span>
        <span>cost {num(v.median_cost_ratio, 2)}</span>
        {v.today?.open_r != null && <span>open {num(v.today.open_r, 2, true)}R</span>}
      </div>
    </motion.button>
  )
}

function NbaCard({ scores, now }: { scores: ReturnType<typeof useSnapshot<Scoreboard>>; now: number }) {
  const plan = useMemo(() => {
    const d = scores.data
    if (!d) return null
    const seen = new Set<string>()
    const all = [...(d.yesterday?.games ?? []), ...(d.today?.games ?? []), ...(d.tomorrow?.games ?? [])]
      .filter((g) => (seen.has(g.id) ? false : (seen.add(g.id), true)))
      .sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
    const live = all.filter((g) => g.state === 'in')
    const finals = all.filter((g) => g.state === 'post')
    const lastDay = finals.length ? klDay(finals[finals.length - 1].date) : null
    const results = finals.filter((g) => klDay(g.date) === lastDay)
    const next = all.filter((g) => g.state === 'pre')
    return { live, results, next }
  }, [scores.data])
  if (!plan) return null
  const tiles = plan.live.length ? plan.live : plan.results
  const label = plan.live.length ? `${plan.live.length} live now` : plan.results.length ? (klDay(plan.results[0].date) === klDay(new Date(now)) ? "This morning's results" : 'Latest results') : 'NBA'
  return (
    <Section title="NBA" action={<button className="link" onClick={go('nba')}>All games <CaretRight size={12} weight="bold" /></button>}>
      {tiles.length > 0 && (
        <>
          <div className="home-sub">
            {plan.live.length > 0 && <span className="live-dot" />}
            {label}
          </div>
          <motion.div className="home-scores" variants={listVariants} initial="hidden" animate="show">
            {tiles.map((g) => (
              <ScoreTile key={g.id} g={g} />
            ))}
          </motion.div>
        </>
      )}
      {plan.next[0] && (
        <motion.button className="glass home-next" onClick={() => (tick(), openGame(plan.next[0].id))} {...press}>
          <span className="small muted">Next tip-off</span>
          <span className="home-next-teams">
            <img className="team-logo" src={logoOf(plan.next[0].away)} alt="" width={24} height={24} />
            {plan.next[0].away.abbr}
            <span className="muted small">@</span>
            {plan.next[0].home.abbr}
            <img className="team-logo" src={logoOf(plan.next[0].home)} alt="" width={24} height={24} />
          </span>
          <span className="num home-next-time">{klTime(plan.next[0].date)}</span>
        </motion.button>
      )}
    </Section>
  )
}

function ScoreTile({ g }: { g: NbaGame }) {
  const done = g.state === 'post'
  return (
    <motion.button className={'home-tile' + (g.state === 'in' ? ' home-tile--live' : '')} variants={itemVariants} onClick={() => (tick(), openGame(g.id))} whileTap={{ scale: 0.96 }}>
      {[g.away, g.home].map((s) => (
        <span key={s.abbr} className={'home-tile-side' + (done && !s.winner ? ' lost' : '')}>
          <img className="team-logo" src={logoOf(s)} alt="" width={24} height={24} loading="lazy" />
          <b>{s.abbr}</b>
          <span className="num">
            <Score value={s.score} />
          </span>
        </span>
      ))}
      <span className="home-tile-st">{g.state === 'in' ? g.detail : g.detail === 'Final' ? 'Final' : g.detail}</span>
    </motion.button>
  )
}

function CyberCard({ items, kev, now }: { items: NewsItem[] | null; kev: NewsItem | null; now: number }) {
  const k = kev ? parseKev(kev) : null
  const co = kev ? companyFor(kev.title) : null
  return (
    <Section title="Cyber" action={<button className="link" onClick={go('cyber')}>All stories <CaretRight size={12} weight="bold" /></button>}>
      {k && co && (
        <motion.a className="glass glass--danger home-kev" href={kev!.url} target="_blank" rel="noopener noreferrer" {...fadeUp} {...press}>
          <LogoTile src={co.logo} fallback={co.name.slice(0, 2).toUpperCase()} size={44} danger label={co.name} />
          <span className="home-kev-body">
            <span className="kicker kicker--danger">Exploited · CISA KEV · {ago(kev!.published_at, now)}</span>
            <b>{k.product ? `${k.product} — ${k.name}` : k.name}</b>
            <em>{k.cve}{k.due ? ` · patch by ${k.due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : ''}</em>
          </span>
        </motion.a>
      )}
      {items ? (
        items.length ? (
          <StoryList items={items} now={now} kicker={cyberKicker} lead grouped={false} max={3} />
        ) : (
          <p className="empty">Quiet in the last three days.</p>
        )
      ) : (
        <StorySkeleton rows={3} />
      )}
    </Section>
  )
}
