import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowDownRight } from '@phosphor-icons/react/dist/csr/ArrowDownRight'
import { ArrowUpRight } from '@phosphor-icons/react/dist/csr/ArrowUpRight'
import { CheckCircle } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { CalendarBlank } from '@phosphor-icons/react/dist/csr/CalendarBlank'
import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { ChartLineUp } from '@phosphor-icons/react/dist/csr/ChartLineUp'
import { Flask } from '@phosphor-icons/react/dist/csr/Flask'
import { Info } from '@phosphor-icons/react/dist/csr/Info'
import { Pause } from '@phosphor-icons/react/dist/csr/Pause'
import { Siren } from '@phosphor-icons/react/dist/csr/Siren'
import { WarningCircle } from '@phosphor-icons/react/dist/csr/WarningCircle'
import type { BotAlert, StatusPayload, StrategyStatus } from '../types'
import { codeText, faultList, layoutOf, strategyName, strategyTone, unreviewed } from '../lib/strategies'
import { ago, klDateTime, klTime, num, until } from '../lib/time'
import { useNow } from '../lib/useNow'
import { closedNote, fxClosed } from '../lib/marketHours'
import { ageMinutes, freshnessLevel, healthIssues, healthProblems, useBot } from '../lib/useBot'
import { DAY_STEPS, SKIP_TEXT, TYPE_HEADING, alertText, cleanText, clearedAt, conditionSubject, dayStep, eventType, fnum, fstr, isCleared, isHolidayNoise, isProblem, isTest, parseDailySummary, rOf, senderHealth, sideOf, skipText, strategyTag, type SenderHealth } from '../lib/botEvents'
import { FinishedCard, RedBanners, RunningCard } from './StrategyCards'
import NotificationsCard from '../components/NotificationsCard'
import { CountUp, EASE, Skeleton, fadeUp, itemVariants, listVariants, press, tick } from '../components/motion'

const KL = 'Asia/Kuala_Lumpur'

export default function BotStatus({ email }: { email: string }) {
  const now = useNow(15_000)
  const { allowed, status, alerts, loaded, error } = useBot(true, 120)

  if (error && !status) return <div className="banner banner--crit">Couldn't load bot status: {error}. Trying again…</div>
  if (allowed === null || (allowed && !loaded))
    return (
      <>
        <Skeleton h={220} r={24} />
        <div style={{ height: 12 }} />
        <Skeleton h={120} r={22} />
      </>
    )
  if (!allowed)
    return (
      <div className="glass bot-card">
        <h2 className="h2">No access</h2>
        <p className="sub">
          Signed in as <b>{email}</b>, but this account isn't on the allowlist for bot data.
        </p>
      </div>
    )
  const p: StatusPayload = status?.payload ?? {}
  return (
    <>
      {error && <div className="banner banner--warn" role="status">Couldn't refresh just now. Showing the last update.</div>}
      <Loaded p={p} status={status} alerts={alerts} now={now} />
    </>
  )
}

const PICK_KEY = 'pulse_strategy'
export function Loaded({ p, status, alerts, now, demo = false }: { p: StatusPayload; status: { captured_at: string; payload: StatusPayload } | null; alerts: BotAlert[]; now: number; demo?: boolean }) {
  // Without a v3 entry this is every strategy, v2 first. With one, v3 leads and v2 is in `finished`.
  const { v3, active: list, main, finished } = layoutOf(p)
  const [pick, setPick] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PICK_KEY)
    } catch {
      return null
    }
  })
  const cur = list.find((x) => x.id === pick) ?? main
  const choose = (id: string) => {
    tick()
    setPick(id)
    try {
      localStorage.setItem(PICK_KEY, id)
    } catch {
      /* private mode: just don't remember */
    }
  }
  const many = list.length > 1
  return (
    <>
      {v3 ? (
        <RedBanners list={[...list, ...finished]} />
      ) : (
        faultList(p).map((f) => <FaultBanner key={f.name} name={many ? f.name : null} faults={f.faults} unresolved={f.unresolved} />)
      )}
      {many && <StrategySwitch list={list} cur={cur!.id} onPick={choose} />}
      {status && cur ? <DayHero s={cur} captured={status.captured_at} now={now} many={many} v3={v3} /> : <Waiting />}
      {status && <Problems p={p} now={now} />}
      {cur && (v3 ? <RunningCard s={cur} /> : <V2Card s={cur} />)}
      {finished.map((s) => (
        <FinishedCard key={s.id} s={s} />
      ))}
      <Senders list={senderHealth(alerts, status, now)} now={now} />
      {!demo && <NotificationsCard />}
      <Feed alerts={alerts} now={now} strategy={many && !v3 ? cur : null} names={many && !v3 ? Object.fromEntries(list.map((x) => [x.id, strategyName(x)])) : null} label={v3 || !many} />
      {status && <Details p={p} s={cur} finished={finished} now={now} />}
    </>
  )
}

function StrategySwitch({ list, cur, onPick }: { list: StrategyStatus[]; cur: string; onPick: (id: string) => void }) {
  return (
    <div className="bot-switch" role="tablist" aria-label="Strategy">
      {list.map((x) => {
        const st = dayStep(x.today?.state)
        const bad = list.some((y) => y.id === 'v3') ? strategyTone(x) === 'red' : (x.faults ?? 0) > 0 || st.end === 'fault'
        const tone = bad ? 'crit' : st.code === 'IN POSITION' || st.code === 'EXITING' ? 'pos' : st.end === 'skip' || st.index < 0 ? 'idle' : 'ok'
        return (
          <motion.button key={x.id} role="tab" aria-selected={x.id === cur} className={'bot-switch-btn' + (x.id === cur ? ' on' : '')} onClick={() => onPick(x.id)} whileTap={{ scale: 0.95 }}>
            {x.id === cur && <motion.span layoutId="strat-pill" className="bot-switch-pill" transition={{ type: 'spring', stiffness: 480, damping: 36 }} />}
            <span className={'bot-switch-dot bot-switch-dot--' + tone} />
            <span className="bot-switch-txt">
              <b>{strategyName(x)}</b>
              <em>{[x.mode && x.mode !== 'live' ? x.mode : null, x.today?.state ? codeText(x.today.state) ?? sentence(x.today.state.replaceAll('_', ' ')) : null].filter(Boolean).join(' · ') || '—'}</em>
            </span>
          </motion.button>
        )
      })}
    </div>
  )
}

function FaultBanner({ faults, name, unresolved }: { faults: number; name: string | null; unresolved: number | null }) {
  return (
    <motion.div className="glass glass--danger bot-fault" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}>
      <Siren size={30} weight="fill" />
      <div>
        <b>
          {name ? `${name}: ` : ''}
          {faults} execution fault{faults > 1 ? 's' : ''}
        </b>
        <span>
          {unresolved != null ? `${unresolved} unresolved · ` : ''}Phase 1 kill rule counts every fault, resolved or not.
        </span>
      </div>
    </motion.div>
  )
}

function Waiting() {
  return (
    <motion.div className="glass glass--hero bot-hero" {...fadeUp}>
      <div className="row-between">
        <span className="kicker">Today · USDJPY v2</span>
        <span className="home-wait">
          <span className="home-wait-dot" />
          Waiting
        </span>
      </div>
      <h2 className="bot-wait-title">No status from the server yet</h2>
      <p className="sub" style={{ margin: 0 }}>
        The day state, levels and v2 progress appear here once the status pusher on the VPS starts sending. Telegram carries on as normal in the
        meantime.
      </p>
      <a className="link" href="#/bot/demo">
        See how it looks with sample data
      </a>
      <Stepper state={undefined} />
    </motion.div>
  )
}

function DayHero({ s, captured, now, many, v3 }: { s: StrategyStatus; captured: string; now: number; many: boolean; v3: boolean }) {
  const level = freshnessLevel(ageMinutes(captured, now))
  const t = s.today ?? {}
  const st = dayStep(t.state)
  const inPos = st.code === 'IN POSITION' || st.code === 'EXITING'
  // Weekends: the pusher sends no state while FX is closed.
  const closed = !t.state && fxClosed(now)
  // From v3 on, a fault state is red only while a fault is unreviewed.
  const red = st.end === 'fault' && (!v3 || unreviewed(s) > 0)
  const label = closed ? 'Market closed' : v3 && !t.state ? 'No day status in this update' : st.code === 'RESOLVING' ? codeText(st.code) : v3 && st.end === 'fault' ? sentence(st.code) : st.end === 'skip' ? 'No trade today' : st.end === 'fault' ? st.code : st.code === 'UNKNOWN' ? '—' : sentence(st.code)
  return (
    <motion.section className={'glass glass--hero bot-hero bot-hero--' + level + (red ? ' bot-hero--fault' : '')} {...fadeUp}>
      <span className="hero-glow" aria-hidden="true" />
      <div className="row-between">
        <span className={'fresh-inline fresh--' + level}>
          <span className="fresh-dot" />
          {level === 'ok' ? 'Live' : 'Stale'} · {ago(captured, now)}
        </span>
        <span className="small muted">
          {v3 ? (
            [strategyName(s), t.fx_day ? fmtDay(t.fx_day) : null].filter(Boolean).join(' · ')
          ) : (
            <>
              {many ? `${s.instrument ?? strategyName(s)} · ` : ''}FX day {t.fx_day ? fmtDay(t.fx_day) : '—'}
            </>
          )}
        </span>
      </div>
      {level !== 'ok' && <p className={'hero-warn hero-warn--' + level}>No update for {ago(captured, now).replace(' ago', '')}: the server may have stopped sending.</p>}

      <div className="bot-state-row">
        <div>
          <div className={'bot-state' + (red ? ' bot-state--fault' : inPos ? ' bot-state--pos' : '') + (label && label.length > 16 ? ' bot-state--long' : '')}>{label}</div>
          {closed && <div className="sub" style={{ margin: '2px 0 0' }}>{closedNote(now)}</div>}
          {st.end === 'skip' && <div className="sub" style={{ margin: '2px 0 0' }}>{SKIP_TEXT[st.code] ?? st.code}</div>}
          {t.next_event?.label && t.next_event.at && st.end !== 'skip' && (
            <div className="sub" style={{ margin: '2px 0 0' }}>
              {t.next_event.label} {klTime(t.next_event.at)} KL · {until(t.next_event.at, now)}
            </div>
          )}
        </div>
        {t.open_r != null && (
          <div className={'bot-open num ' + (t.open_r >= 0 ? 'tone-pos' : 'tone-neg')}>
            {num(t.open_r, 2, true)}R<span>open</span>
          </div>
        )}
      </div>

      {!closed && (!v3 || (st.index >= 0 && (st.end !== 'fault' || red))) && <Stepper state={t.state} />}

      {(t.range_high != null || t.entry != null) && (
        <div className="bot-levels">
          {t.range_high != null && <Level label="Range high" v={t.range_high} />}
          {t.range_low != null && <Level label="Range low" v={t.range_low} />}
          {t.side && <Level label="Side" text={t.side} />}
          {t.entry != null && <Level label="Entry" v={t.entry} />}
          {t.stop != null && <Level label="Stop" v={t.stop} />}
          {t.target != null && <Level label="Target" v={t.target} />}
        </div>
      )}
      {t.note && <p className="bot-note">{t.note}</p>}
    </motion.section>
  )
}

function Level({ label, v, text }: { label: string; v?: number | null; text?: string }) {
  return (
    <div className="bot-level">
      <span>{label}</span>
      <b className="num">{text ?? num(v, 3)}</b>
    </div>
  )
}

function Stepper({ state }: { state?: string }) {
  const st = dayStep(state)
  const names = ['Collecting', 'Armed', st.code === 'RESOLVING' ? 'Checking' : 'In position', 'Exiting', st.end === 'skip' ? 'Skipped' : st.end === 'fault' ? 'Fault' : 'Closed']
  return (
    <ol className="bot-steps" aria-label="Day progress">
      {DAY_STEPS.map((_, i) => {
        const done = st.end === 'skip' ? i === 4 : i < st.index || (i === 4 && st.end === 'normal')
        const cur = st.end === 'skip' ? i === 4 : i === st.index && st.end !== 'normal'
        const cls = 'bot-step' + (done ? ' done' : '') + (cur ? ' cur' : '') + (st.end === 'fault' && cur ? ' fault' : '') + (st.end === 'skip' && i < 4 ? ' skipped' : '')
        return (
          <li key={i} className={cls}>
            <span className="bot-step-dot">{cur && <motion.span layoutId="step-ring" className="bot-step-ring" />}</span>
            <span className="bot-step-name">{names[i]}</span>
          </li>
        )
      })}
    </ol>
  )
}

function Problems({ p, now }: { p: StatusPayload; now: number }) {
  const list = healthIssues(p, now).filter((x) => !x.strategy).map((x) => x.text)
  if (!list.length) return null
  return (
    <motion.ul className="glass bot-problems" variants={listVariants} initial="hidden" animate="show">
      {list.map((x) => (
        <motion.li key={x} variants={itemVariants}>
          <WarningCircle size={18} weight="fill" />
          {x}
        </motion.li>
      ))}
    </motion.ul>
  )
}

function V2Card({ s: v }: { s: StrategyStatus }) {
  const n = v.trades ?? 0
  const target = v.target ?? 30
  const kill = v.cost_kill ?? 2
  const cost = v.median_cost_ratio
  const costPct = cost != null ? Math.min(100, (cost / kill) * 100) : 0
  const skips = Object.entries(v.skips ?? {}).filter(([, c]) => c > 0)
  return (
    <section className="section">
      <div className="sec-head">
        <h2 className="h2">{v.id === 'v2' ? 'v2 measurement' : `${strategyName(v)} measurement`}</h2>
        <span className="sec-note">{v.phase ?? 'Phase 1'}</span>
      </div>
      <div className="glass bot-card">
        <div className="bot-v2-top">
          <div>
            <div className="bot-big num">
              <CountUp value={n} />
              <span className="muted">/{target}</span>
            </div>
            <div className="small muted">trades measured</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className={'bot-big num ' + ((v.cum_r ?? 0) >= 0 ? 'tone-pos' : 'tone-neg')}>
              <CountUp value={v.cum_r ?? 0} decimals={2} prefix={(v.cum_r ?? 0) > 0 ? '+' : ''} />R
            </div>
            <div className="small muted">cumulative · mean {num(v.mean_r, 2, true)}R</div>
          </div>
        </div>
        <div className="bot-bar">
          <motion.span initial={{ width: 0 }} animate={{ width: `${Math.min(100, (n / target) * 100)}%` }} transition={{ duration: 0.8, ease: EASE }} />
        </div>
        <div className="row-between bot-cost-head">
          <span className="small muted">Median cost ratio</span>
          <span className="num">
            {num(cost, 2)} <span className="muted small">/ kill at {num(kill, 1)}</span>
          </span>
        </div>
        <div className="bot-bar bot-bar--cost">
          <motion.span className={costPct >= 80 ? 'crit' : costPct >= 60 ? 'warn' : ''} initial={{ width: 0 }} animate={{ width: `${costPct}%` }} transition={{ duration: 0.8, ease: EASE }} />
          <i style={{ left: '100%' }} />
        </div>
        <div className="bot-v2-foot">
          <span className={'pill ' + ((v.faults ?? 0) > 0 ? 'pill--out' : 'pill--prob')}>
            {v.faults ?? 0} execution fault{(v.faults ?? 0) === 1 ? '' : 's'}
            {v.faults_unresolved != null && (v.faults ?? 0) > 0 ? ` · ${v.faults_unresolved} unresolved` : ''}
          </span>
          {skips.map(([k, c]) => (
            <span key={k} className="pill pill--dtd">
              {sentence(k.replaceAll('_', ' '))} × {c}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

function Senders({ list, now }: { list: SenderHealth[]; now: number }) {
  return (
    <section className="section">
      <div className="sec-head">
        <h2 className="h2">Last heard from</h2>
      </div>
      <div className="bot-senders">
        {list.map((s) => (
          <div key={s.sender} className={'glass bot-sender bot-sender--' + s.level}>
            <span className="bot-sender-top">
              <span className="bot-sender-dot" />
              {s.label}
            </span>
            <b>{s.last ? ago(s.last, now) : '—'}</b>
            <em>{s.note}</em>
          </div>
        ))}
      </div>
    </section>
  )
}

type Filter = 'all' | 'trades' | 'problems' | 'daily'

/** Messages drawn at once; the rest are one tap away. Keeps the page light on the phone. */
const FEED_PAGE = 30
function Feed({ alerts, now, strategy, names, label }: { alerts: BotAlert[]; now: number; strategy: StrategyStatus | null; names: Record<string, string> | null; label: boolean }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [limit, setLimit] = useState(FEED_PAGE)
  const matching = useMemo(
    () =>
      alerts.filter((a) => {
        // With several strategies, show the picked one's messages plus system-wide ones (no strategy tag).
        const tag = fstr(a, 'strategy')
        if (strategy && tag && tag !== strategy.id) return false
        const t = eventType(a)
        if (filter === 'trades') return t === 'trade.opened' || t === 'trade.closed' || t === 'day.skip'
        if (filter === 'daily') return t === 'summary.daily'
        if (filter === 'problems') return isProblem(a)
        return true
      }),
    [alerts, filter, strategy],
  )
  const shown = useMemo(() => matching.slice(0, limit), [matching, limit])
  const cleared = useMemo(() => clearedAt(alerts), [alerts])
  const groups = useMemo(() => {
    const out: { day: string; items: BotAlert[] }[] = []
    for (const a of shown) {
      const d = new Date(a.sent_at).toLocaleDateString('en-CA', { timeZone: KL })
      if (out[out.length - 1]?.day === d) out[out.length - 1].items.push(a)
      else out.push({ day: d, items: [a] })
    }
    return out
  }, [shown])
  return (
    <section className="section">
      <div className="sec-head">
        <h2 className="h2">Messages</h2>
        <span className="sec-note">{strategy ? `${strategyName(strategy)} + system` : 'Same events as Telegram'}</span>
      </div>
      <div className="chips">
        {(
          [
            ['all', 'All'],
            ['trades', 'Trades'],
            ['problems', 'Problems'],
            ['daily', 'Daily'],
          ] as [Filter, string][]
        ).map(([k, l]) => (
          <motion.button key={k} className={'chip' + (filter === k ? ' chip--on' : '')} onClick={() => (tick(), setFilter(k), setLimit(FEED_PAGE))} whileTap={{ scale: 0.94 }}>
            {filter === k && <motion.span layoutId="bot-chip" className="chip-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
            {l}
          </motion.button>
        ))}
      </div>
      {groups.length === 0 ? (
        <div className="glass bot-empty">
          <ChartLineUp size={28} weight="duotone" />
          <p>
            {filter === 'all'
              ? 'No messages yet. Trades, errors, the 07:00 KL daily summary and watchdog alerts will land here once the pusher is running.'
              : 'Nothing here yet.'}
          </p>
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.day} className="bot-day">
            <div className="bot-day-head">
              <span>{dayLabel(g.day, now)}</span>
            </div>
            <motion.ul className="bot-msgs" variants={listVariants} initial="hidden" animate="show">
              {g.items.map((a) => (
                <Message key={a.id} a={a} now={now} tag={names && !fstr(a, 'strategy') ? 'System' : null} clearedTime={cleared.get(a.id) ?? null} strategy={label ? strategyTag(a) : null} />
              ))}
            </motion.ul>
          </div>
        ))
      )}
      {matching.length > shown.length && (
        <button className="btn btn--ghost btn--wide" onClick={() => setLimit((n) => n + FEED_PAGE)}>
          Show older messages
        </button>
      )}
    </section>
  )
}

/** One Telegram-style message. Each type gets its own layout; tap to see the exact Telegram text. */
function Message({ a, tag, clearedTime, strategy }: { a: BotAlert; now: number; tag?: string | null; clearedTime?: string | null; strategy?: string | null }) {
  const [open, setOpen] = useState(false)
  const t = eventType(a)
  const time = klTime(a.sent_at)
  const raw = a.telegram_text ?? a.body
  const shown = alertText(a)
  // Offer the raw text only when it says more than the card does.
  const canOpen = Boolean(raw && (t === 'summary.daily' || (a.telegram_text && cleanText(a.telegram_text) !== shown) || (!a.telegram_text && (a.body?.length ?? 0) > 160)))

  if (t === 'day.skip')
    return (
      <motion.li variants={itemVariants} className="bot-sys">
        <Pause size={13} weight="fill" />
        {strategy && <StrategyTag id={strategy} />}
        {skipText(a, Boolean(strategy))}
        <span>{time}</span>
      </motion.li>
    )

  if (isTest(a))
    return (
      <motion.li variants={itemVariants} className="msg msg--test">
        <span className="msg-ic">
          <Flask size={18} weight="duotone" />
        </span>
        <motion.div className="msg-bubble" onClick={canOpen ? () => (tick(), setOpen(!open)) : undefined} {...(canOpen ? press : {})} role={canOpen ? 'button' : undefined} aria-expanded={canOpen ? open : undefined}>
          <div className="msg-head">
            <b>{t === 'watchdog.test' ? 'Watchdog test' : 'Test message'}</b>
            <span className="pill pill--dtd">Test</span>
          </div>
          <p className="msg-text">{shown}</p>
          <AnimatePresence initial={false}>
            {open && raw && (
              <motion.pre className="msg-raw" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: EASE }}>
                {raw}
              </motion.pre>
            )}
          </AnimatePresence>
          <div className="msg-foot">
            {tag && <span className="msg-tag">{tag}</span>}
            {canOpen && (
              <span className="msg-more">
                {open ? 'Hide' : 'Telegram text'} <CaretDown size={11} weight="bold" style={{ transform: open ? 'rotate(180deg)' : undefined }} />
              </span>
            )}
            <span className="msg-time" title={klDateTime(a.sent_at)}>
              {time}
            </span>
          </div>
        </motion.div>
      </motion.li>
    )

  const side = sideOf(a)
  const r = rOf(a)
  let icon: React.ReactNode
  let body: React.ReactNode
  let tone = 'info'
  switch (t) {
    case 'trade.opened': {
      tone = 'trade'
      icon = side === 'SELL' ? <ArrowDownRight size={18} weight="bold" /> : <ArrowUpRight size={18} weight="bold" />
      const lvl = fnum(a, 'level')
      const stop = fnum(a, 'stop')
      const size = fnum(a, 'size')
      body = (
        <>
          <div className="msg-head">
            <span className={'msg-side msg-side--' + (side ?? 'x').toLowerCase()}>{side ?? 'TRADE'}</span>
            <b>Opened{size != null ? ` · ${size} lots` : ''}</b>
          </div>
          {lvl != null || stop != null ? (
            <div className="msg-grid">
              {lvl != null && <Kv k="Fill" v={num(lvl, 3)} />}
              {stop != null && <Kv k="Stop" v={num(stop, 3)} />}
              {lvl != null && stop != null && <Kv k="Risk" v={`${Math.abs((lvl - stop) * 100).toFixed(1)} pips`} />}
            </div>
          ) : (
            <p className="msg-text">{a.title}</p>
          )}
        </>
      )
      break
    }
    case 'trade.closed': {
      tone = r == null ? 'trade' : r >= 0 ? 'win' : 'loss'
      icon = <ChartLineUp size={18} weight="bold" />
      const reason = fstr(a, 'reason') ?? (/\bSTOP\b/i.test(a.title + (a.body ?? '')) ? 'STOP' : /\bTIME\b/i.test(a.title + (a.body ?? '')) ? 'TIME' : null)
      const level = fnum(a, 'level') ?? fnum(a, 'close')
      const pnl = fnum(a, 'pnl')
      body = (
        <>
          <div className="msg-head">
            {side && <span className={'msg-side msg-side--' + side.toLowerCase()}>{side}</span>}
            <b>Closed{reason ? ` · ${reason === 'TIME' ? 'time exit' : reason === 'STOP' ? 'stop hit' : reason.toLowerCase()}` : ''}</b>
          </div>
          <div className="msg-close">
            {r != null && <span className={'msg-r num ' + (r >= 0 ? 'tone-pos' : 'tone-neg')}>{num(r, 2, true)}R</span>}
            <div className="msg-grid">
              {level != null && <Kv k="Close" v={num(level, 3)} />}
              {pnl != null && <Kv k="P&L" v={num(pnl, 2, true)} />}
            </div>
          </div>
          {r == null && level == null && <p className="msg-text">{a.title}</p>}
        </>
      )
      break
    }
    case 'summary.daily': {
      const d = parseDailySummary(a.telegram_text ?? a.body)
      const issues = d.check != null || a.severity !== 'info'
      tone = issues ? 'warn' : 'daily'
      icon = <CalendarBlank size={18} weight="bold" />
      const lines = [d.fxDay, d.v2, d.faults].filter(Boolean) as string[]
      body = (
        <>
          <div className="msg-head">
            <b>Daily summary</b>
            {d.clear && !issues && <span className="pill pill--prob">All clear</span>}
            {issues && <span className="pill pill--dtd">Check</span>}
          </div>
          {d.check && <p className="msg-text msg-check">{d.check}</p>}
          {lines.length ? (
            <ul className="msg-lines">
              {lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : (
            !d.check && <p className="msg-text">{cleanText(a.title)}</p>
          )}
        </>
      )
      break
    }
    case 'bot.error':
    case 'bot.warning':
    case 'watchdog.price_stall':
    case 'watchdog.dropped_alert':
    case 'watchdog.calendar_alert':
    case 'watchdog.calendar_info':
    case 'host.container_down':
    case 'host.duplicate_process':
    case 'host.heartbeat_stale':
    case 'host.candle_divergence':
    case 'host.divergence_unchecked':
    case 'pusher.stale':
    case 'pusher.recovered': {
      const ok = isCleared(a)
      const subject = conditionSubject(a)
      const holiday = !ok && isHolidayNoise(a)
      tone = ok ? 'ok' : clearedTime || holiday ? 'past' : a.severity === 'crit' ? 'crit' : a.severity === 'warn' ? 'warn' : 'info'
      icon = ok ? <CheckCircle size={18} weight="fill" /> : t.startsWith('watchdog.calendar') ? <CalendarBlank size={18} weight="bold" /> : a.severity === 'crit' ? <Siren size={18} weight="fill" /> : a.severity === 'warn' ? <WarningCircle size={18} weight="fill" /> : <Info size={18} weight="bold" />
      const heading = ok && t !== 'pusher.recovered' ? (t === 'watchdog.price_stall' ? `${subject ?? 'Price feed'} back to normal` : `Cleared: ${TYPE_HEADING[t]?.toLowerCase()}${subject ? ` (${subject})` : ''}`) : TYPE_HEADING[t]
      body = (
        <>
          <div className="msg-head">
            <b>{heading}</b>
            {clearedTime ? <span className="pill pill--prob">Cleared {klTime(clearedTime)}</span> : holiday && <span className="pill pill--dtd">Market holiday</span>}
          </div>
          <p className="msg-text">{shown}</p>
        </>
      )
      break
    }
    default:
      tone = a.severity === 'crit' ? 'crit' : a.severity === 'warn' ? 'warn' : 'info'
      icon = <Info size={18} weight="bold" />
      body = (
        <>
          {TYPE_HEADING[t] && (
            <div className="msg-head">
              <b>{TYPE_HEADING[t]}</b>
            </div>
          )}
          <p className="msg-text">{shown}</p>
        </>
      )
  }

  return (
    <motion.li variants={itemVariants} className={'msg msg--' + tone}>
      <span className="msg-ic">{icon}</span>
      <motion.div className="msg-bubble" onClick={canOpen ? () => (tick(), setOpen(!open)) : undefined} {...(canOpen ? press : {})} role={canOpen ? 'button' : undefined} aria-expanded={canOpen ? open : undefined}>
        {body}
        <AnimatePresence initial={false}>
          {open && raw && (
            <motion.pre className="msg-raw" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: EASE }}>
              {raw}
            </motion.pre>
          )}
        </AnimatePresence>
        <div className="msg-foot">
          {strategy && <StrategyTag id={strategy} />}
          {tag && <span className="msg-tag">{tag}</span>}
          {canOpen && (
            <span className="msg-more">
              {open ? 'Hide' : a.telegram_text ? 'Telegram text' : 'Full text'} <CaretDown size={11} weight="bold" style={{ transform: open ? 'rotate(180deg)' : undefined }} />
            </span>
          )}
          <span className="msg-time" title={klDateTime(a.sent_at)}>
            {time}
          </span>
        </div>
      </motion.div>
    </motion.li>
  )
}

/** "v3" / "v2" on a message, from fields.strategy. */
const StrategyTag = ({ id }: { id: string }) => <span className={'strat-tag' + (id === 'v3' ? ' strat-tag--v3' : '')}>{id}</span>

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <span className="msg-kv">
      <em>{k}</em>
      <b className="num">{v}</b>
    </span>
  )
}

function Details({ p, s, finished, now }: { p: StatusPayload; s: StrategyStatus | null; finished: StrategyStatus[]; now: number }) {
  const [open, setOpen] = useState<string | null>(null)
  const h = p.health ?? {}
  const rows: { key: string; title: string; summary: string; content: React.ReactNode }[] = [
    ...[s, ...finished].filter((x) => !finished.length || x?.last_trades).map((x) => {
      const trades = x?.last_trades ?? []
      return {
      key: 'trades' + (x?.id ?? ''),
      title: finished.length ? `Recent trades · ${x?.id ?? ''}` : 'Recent trades',
      summary: trades[0]?.r != null ? `last ${num(trades[0].r, 2, true)}R` : finished.length ? '' : '—',
      content: (
        <ul className="bot-trades">
          {trades.map((r, i) => (
            <li key={i}>
              <span className="small muted">{r.fx_day ? fmtDay(r.fx_day) : '—'}</span>
              <span className={'msg-side msg-side--' + (sideOfText(r.side) ?? 'x').toLowerCase()}>{sideOfText(r.side) ?? '—'}</span>
              <span className="small muted">{r.exit_reason ?? ''}</span>
              <span className="small muted">{r.cost_ratio != null ? `cost ${num(r.cost_ratio, 2)}` : ''}</span>
              <b className={'num ' + ((r.r ?? 0) >= 0 ? 'tone-pos' : 'tone-neg')}>{num(r.r, 2, true)}R</b>
            </li>
          ))}
          {!trades.length && <li className="small muted">No trades yet.</li>}
        </ul>
      ),
      }
    }),
    {
      key: 'health',
      title: 'Health',
      summary: healthProblems(p, now).length ? `${healthProblems(p, now).length} issue(s)` : 'All good',
      content: (
        <div className="info-card" style={{ padding: 0 }}>
          {[
            ['Last price tick', ago(h.last_tick_at, now)],
            ['Ticks in the last 15 min', String(h.ticks_last_15m ?? '—')],
            ['Container up since', klDateTime(h.bot_started_at)],
            ['Restarts', String(h.restart_count ?? '—')],
            ['Stream drops today', String(h.stream_drops_today ?? '—')],
            ['IG session errors today', String(h.ig_session_errors_today ?? '—')],
            ['Pricefeed last candle', ago(h.pricefeed_last_candle_at, now)],
            ['Watchdog last ran', ago(h.watchdog_last_run_at, now)],
          ]
            .filter(([, v]) => v !== '—' && v !== 'undefined')
            .map(([k, v]) => (
            <div key={k} className="info-row">
              <span>{k}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
      ),
    },
    {
      key: 'extras',
      title: 'Also running',
      summary: p.paper ? `${p.paper.strategies ?? '—'} paper strategies` : p.calendar ? 'Macro calendar' : '—',
      content: (
        <div className="info-card" style={{ padding: 0 }}>
          {p.calendar && (
            <div className="info-row">
              <span>Macro calendar</span>
              <b>{p.calendar.ok === false ? 'Needs attention' : p.calendar.next_event?.name ? `${p.calendar.next_event.name} · ${until(p.calendar.next_event.at, now)}` : 'OK'}</b>
            </div>
          )}
          {p.paper && (
            <div className="info-row">
              <span>Paper strategies</span>
              <b>
                {p.paper.strategies ?? '—'} · {p.paper.signals_today ?? 0} signals today
              </b>
            </div>
          )}
          {p.calendar?.note && <p className="bot-note">{p.calendar.note}</p>}
        </div>
      ),
    },
  ]
  return (
    <section className="section">
      <div className="glass bot-folds">
        {rows.map((r) => (
          <div key={r.key} className="bot-fold">
            <motion.button className="bot-fold-head" onClick={() => (tick(), setOpen(open === r.key ? null : r.key))} aria-expanded={open === r.key} {...press}>
              <b>{r.title}</b>
              <span className="small muted">{r.summary}</span>
              <CaretDown size={14} weight="bold" style={{ transform: open === r.key ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
            </motion.button>
            <AnimatePresence initial={false}>
              {open === r.key && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.24, ease: EASE }} style={{ overflow: 'hidden' }}>
                  <div className="bot-fold-body">{r.content}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </section>
  )
}

const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()
const sideOfText = (s?: string | null) => (!s ? null : /BUY|LONG/i.test(s) ? 'BUY' : /SELL|SHORT/i.test(s) ? 'SELL' : null)
const fmtDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
function dayLabel(d: string, now: number) {
  const today = new Date(now).toLocaleDateString('en-CA', { timeZone: KL })
  const y = new Date(now - 86_400_000).toLocaleDateString('en-CA', { timeZone: KL })
  return d === today ? 'Today' : d === y ? 'Yesterday' : fmtDay(d)
}
