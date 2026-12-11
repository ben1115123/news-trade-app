import { useCallback, useEffect, useState } from 'react'
import Login from '../components/Login'
import { supabase } from '../supabase'
import type { BotAlert, BotStatusRow, StatusPayload } from '../types'
import { ago, klDateTime, klTime, num, until } from '../lib/time'
import { useNow } from '../lib/useNow'
import { useSession } from '../lib/useSession'

const STALE_WARN_MIN = 10
const STALE_CRIT_MIN = 30

export default function BotPage() {
  const session = useSession()
  if (session === undefined) return <p className="empty">Loading…</p>
  return (
    <>
      <header className="page-head">
        <h1>Bot</h1>
        {session && (
          <button className="link" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        )}
      </header>
      {session ? <BotStatus email={session.user.email ?? ''} /> : <Login />}
    </>
  )
}

function BotStatus({ email }: { email: string }) {
  const now = useNow(15_000)
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [status, setStatus] = useState<BotStatusRow | null>(null)
  const [alerts, setAlerts] = useState<BotAlert[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  const refresh = useCallback(async () => {
    const [s, a] = await Promise.all([
      supabase.from('bot_status').select('id,captured_at,received_at,payload').order('captured_at', { ascending: false }).limit(1),
      supabase.from('bot_alerts').select('id,sent_at,kind,severity,title,body').order('sent_at', { ascending: false }).limit(60),
    ])
    if (s.error || a.error) setError((s.error ?? a.error)!.message)
    else {
      setError(null)
      setStatus((s.data?.[0] as BotStatusRow) ?? null)
      setAlerts((a.data as BotAlert[]) ?? [])
    }
    setLoaded(true)
  }, [])

  useEffect(() => {
    supabase.rpc('am_i_allowed').then(({ data }) => setAllowed(Boolean(data)))
  }, [email])

  useEffect(() => {
    if (!allowed) return
    refresh()
    const poll = setInterval(refresh, 60_000)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    const ch = supabase
      .channel('bot-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bot_status' }, (p) =>
        setStatus(p.new as BotStatusRow),
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bot_alerts' }, (p) =>
        setAlerts((prev) => [p.new as BotAlert, ...prev].slice(0, 60)),
      )
      .subscribe()
    return () => {
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(ch)
    }
  }, [allowed, refresh])

  if (allowed === null) return <p className="empty">Checking access…</p>
  if (!allowed)
    return (
      <div className="card">
        <h2 className="h2">No access</h2>
        <p className="sub">
          Signed in as <b>{email}</b>, but this account isn't on the allowlist for bot data.
        </p>
      </div>
    )
  if (!loaded) return <p className="empty">Loading…</p>
  if (error) return <div className="banner banner--crit">Couldn't load bot status: {error}</div>

  const p: StatusPayload = status?.payload ?? {}
  const ageMin = status ? (now - Date.parse(status.captured_at)) / 60000 : Infinity

  return (
    <>
      <Freshness captured={status?.captured_at ?? null} ageMin={ageMin} now={now} />
      {status ? (
        <>
          <Today p={p} now={now} />
          <Headline p={p} />
          <Health p={p} now={now} />
          <LastTrades p={p} />
          <Extras p={p} now={now} />
        </>
      ) : (
        <div className="card">
          <h2 className="h2">Waiting for the first status</h2>
          <p className="sub">
            The server hasn't sent anything yet. Once the trading-system chat sets up the status pusher on the VPS,
            this page fills in on its own.
          </p>
        </div>
      )}
      <Alerts alerts={alerts} now={now} />
    </>
  )
}

function Freshness({ captured, ageMin, now }: { captured: string | null; ageMin: number; now: number }) {
  if (!captured) return null
  const level = ageMin >= STALE_CRIT_MIN ? 'crit' : ageMin >= STALE_WARN_MIN ? 'warn' : 'ok'
  return (
    <div className={'fresh fresh--' + level}>
      <span className="fresh-dot" />
      {level === 'ok' ? 'Live' : 'Stale'} · status from {ago(captured, now)}
      {level !== 'ok' && <span> — the server may have stopped sending</span>}
    </div>
  )
}

function stateClass(state?: string): string {
  if (!state) return 'state--idle'
  if (state === 'IN POSITION' || state === 'IN_POSITION') return 'state--pos'
  if (state === 'ARMED' || state === 'EXITING') return 'state--armed'
  if (state === 'COLLECTING') return 'state--collect'
  if (state === 'REJECTED' || state === 'FILL_UNKNOWN' || state.includes('STUCK')) return 'state--fault'
  return 'state--idle'
}

function Today({ p, now }: { p: StatusPayload; now: number }) {
  const t = p.today ?? {}
  return (
    <section className="card">
      <div className="row-between">
        <span className="label">FX day {t.fx_day ?? '—'} · USDJPY Asian breakout</span>
      </div>
      <div className={'state ' + stateClass(t.state)}>{(t.state ?? 'UNKNOWN').replaceAll('_', ' ')}</div>
      {t.next_event?.label && (
        <p className="sub">
          Next: {t.next_event.label} at {klTime(t.next_event.at)} KL ({until(t.next_event.at, now)})
        </p>
      )}
      <div className="grid grid--3">
        <Stat label="Range high" value={num(t.range_high, 3)} />
        <Stat label="Range low" value={num(t.range_low, 3)} />
        <Stat label="Side" value={t.side ?? '—'} />
        {t.entry != null && <Stat label="Entry" value={num(t.entry, 3)} />}
        {t.stop != null && <Stat label="Stop" value={num(t.stop, 3)} />}
        {t.target != null && <Stat label="Target" value={num(t.target, 3)} />}
        {t.open_r != null && <Stat label="Open R" value={num(t.open_r, 2, true)} tone={t.open_r >= 0 ? 'pos' : 'neg'} />}
      </div>
      {t.note && <p className="sub">{t.note}</p>}
    </section>
  )
}

function Headline({ p }: { p: StatusPayload }) {
  const v = p.v2 ?? {}
  const n = v.trades ?? 0
  const target = v.target ?? 30
  const kill = v.cost_kill ?? 2.0
  const costPct = v.median_cost_ratio != null ? Math.min(100, (v.median_cost_ratio / kill) * 100) : 0
  const skips = Object.entries(v.skips ?? {}).sort((a, b) => b[1] - a[1])
  return (
    <section className="card">
      <div className="row-between">
        <span className="label">v2 measurement{v.phase ? ` · ${v.phase}` : ''}</span>
        <span className="label mono">
          {n}/{target}
        </span>
      </div>
      <div className="bar">
        <div className="bar-fill" style={{ width: `${Math.min(100, (n / target) * 100)}%` }} />
      </div>
      <div className="grid grid--3">
        <Stat label="Cum R" value={num(v.cum_r, 2, true)} tone={(v.cum_r ?? 0) >= 0 ? 'pos' : 'neg'} big />
        <Stat label="Mean R" value={num(v.mean_r, 2, true)} tone={(v.mean_r ?? 0) >= 0 ? 'pos' : 'neg'} big />
        <Stat
          label="Exec faults"
          value={String(v.faults ?? '—')}
          tone={(v.faults ?? 0) > 0 ? 'neg' : 'pos'}
          hint="Kill on any"
          big
        />
      </div>
      <div className="row-between mt">
        <span className="label">Median cost ratio</span>
        <span className="mono">
          {num(v.median_cost_ratio, 2)} <span className="muted">/ kill {num(kill, 1)}</span>
        </span>
      </div>
      <div className="bar bar--thin">
        <div
          className={'bar-fill ' + (costPct >= 80 ? 'bar-fill--crit' : costPct >= 60 ? 'bar-fill--warn' : '')}
          style={{ width: `${costPct}%` }}
        />
      </div>
      {skips.length > 0 && (
        <div className="skips">
          {skips.map(([k, c]) => (
            <span key={k} className="tag">
              {k} × {c}
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

function Health({ p, now }: { p: StatusPayload; now: number }) {
  const h = p.health ?? {}
  const tickAge = h.last_tick_at ? (now - Date.parse(h.last_tick_at)) / 60000 : null
  return (
    <section className="card">
      <span className="label">Health</span>
      <div className="grid grid--2">
        <Stat label="Last tick" value={ago(h.last_tick_at, now)} tone={tickAge != null && tickAge > 5 ? 'neg' : undefined} />
        <Stat label="Ticks / 15m" value={String(h.ticks_last_15m ?? '—')} />
        <Stat label="Container up since" value={klDateTime(h.bot_started_at)} />
        <Stat label="Restarts" value={String(h.restart_count ?? '—')} tone={(h.restart_count ?? 0) > 0 ? 'neg' : undefined} />
        <Stat label="Stream drops today" value={String(h.stream_drops_today ?? '—')} tone={(h.stream_drops_today ?? 0) > 0 ? 'warn' : undefined} />
        <Stat label="IG session errors" value={String(h.ig_session_errors_today ?? '—')} tone={(h.ig_session_errors_today ?? 0) > 0 ? 'warn' : undefined} />
        <Stat label="Pricefeed candle" value={ago(h.pricefeed_last_candle_at, now)} />
        <Stat label="Watchdog ran" value={ago(h.watchdog_last_run_at, now)} />
      </div>
    </section>
  )
}

function LastTrades({ p }: { p: StatusPayload }) {
  const rows = p.last_trades ?? []
  if (!rows.length) return null
  return (
    <section className="card">
      <span className="label">Recent trades</span>
      <table className="table">
        <thead>
          <tr>
            <th className="left">Day</th>
            <th>Side</th>
            <th>R</th>
            <th>Cost</th>
            <th className="left">Exit</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="left mono">{r.fx_day?.slice(5) ?? '—'}</td>
              <td>{r.side ?? '—'}</td>
              <td className={(r.r ?? 0) >= 0 ? 'pos' : 'neg'}>{num(r.r, 2, true)}</td>
              <td>{num(r.cost_ratio, 2)}</td>
              <td className="left muted">{r.exit_reason ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Extras({ p, now }: { p: StatusPayload; now: number }) {
  const c = p.calendar
  const pp = p.paper
  if (!c && !pp) return null
  return (
    <section className="card">
      <span className="label">Also running</span>
      <div className="grid grid--2">
        {c && (
          <Stat
            label="Macro calendar"
            value={c.ok === false ? 'Needs attention' : c.next_event?.name ? `${c.next_event.name} ${until(c.next_event.at, now)}` : 'OK'}
            tone={c.ok === false ? 'warn' : undefined}
          />
        )}
        {pp && <Stat label="Paper strategies" value={`${pp.strategies ?? '—'} · ${pp.signals_today ?? 0} signals today`} />}
      </div>
      {c?.note && <p className="sub">{c.note}</p>}
    </section>
  )
}

const KIND_LABEL: Record<BotAlert['kind'], string> = {
  trade_open: 'Opened',
  trade_close: 'Closed',
  error: 'Error',
  daily_summary: 'Daily',
  watchdog: 'Watchdog',
  info: 'Info',
}

function Alerts({ alerts, now }: { alerts: BotAlert[]; now: number }) {
  const [open, setOpen] = useState<number | null>(null)
  const [kind, setKind] = useState<'all' | 'trades' | 'problems' | 'daily'>('all')
  const shown = alerts.filter((a) =>
    kind === 'all'
      ? true
      : kind === 'trades'
        ? a.kind === 'trade_open' || a.kind === 'trade_close'
        : kind === 'daily'
          ? a.kind === 'daily_summary'
          : a.severity !== 'info' || a.kind === 'error' || a.kind === 'watchdog',
  )
  return (
    <section className="section">
      <h2 className="h2">Alerts</h2>
      <div className="chips">
        {(['all', 'trades', 'problems', 'daily'] as const).map((k) => (
          <button key={k} className={'chip' + (kind === k ? ' chip--on' : '')} onClick={() => setKind(k)}>
            {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="empty">No alerts yet.</p>
      ) : (
        <ul className="alerts">
          {shown.map((a) => (
            <li key={a.id} className={'alert alert--' + a.severity} onClick={() => setOpen(open === a.id ? null : a.id)}>
              <div className="row-between">
                <span className={'alert-kind kind--' + a.kind}>{KIND_LABEL[a.kind] ?? a.kind}</span>
                <span className="muted small" title={klDateTime(a.sent_at)}>
                  {ago(a.sent_at, now)}
                </span>
              </div>
              <div className="alert-title">{a.title}</div>
              {a.body && <pre className={'alert-body' + (open === a.id ? ' alert-body--open' : '')}>{a.body}</pre>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Stat({
  label,
  value,
  tone,
  hint,
  big,
}: {
  label: string
  value: string
  tone?: 'pos' | 'neg' | 'warn'
  hint?: string
  big?: boolean
}) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className={'stat-value' + (big ? ' stat-value--big' : '') + (tone ? ' ' + tone : '')}>{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  )
}
