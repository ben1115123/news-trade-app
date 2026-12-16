import { useState } from 'react'
import { Pulse } from '@phosphor-icons/react/dist/csr/Pulse'
import Fold from '../components/Fold'
import Login from '../components/Login'
import Stat from '../components/Stat'
import { supabase } from '../supabase'
import type { BotAlert, StatusPayload } from '../types'
import { ago, klDateTime, klTime, num, until } from '../lib/time'
import { useNow } from '../lib/useNow'
import { useSession } from '../lib/useSession'
import { ageMinutes, freshnessLevel, healthProblems, isProblemAlert, stateClass, useBot } from '../lib/useBot'

export default function BotPage() {
  const session = useSession()
  if (session === undefined) return <p className="empty">Loading…</p>
  return (
    <>
      <header className="cy-head">
        <span className="bot-mark" aria-hidden="true">
          <Pulse size={26} weight="bold" />
        </span>
        <div style={{ flex: 1 }}>
          <h1>Bot</h1>
          <div className="sub" style={{ margin: 0 }}>USDJPY v2 · {session ? 'status from the server' : 'private to your login'}</div>
        </div>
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
  const { allowed, status, alerts, loaded, error } = useBot(true)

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

  if (!status)
    return (
      <>
        <div className="card">
          <h2 className="h2">Waiting for the first status</h2>
          <p className="sub">
            The server hasn't sent anything yet. Once the trading-system chat sets up the status pusher on the VPS, this
            page fills in on its own.
          </p>
        </div>
        <Alerts alerts={alerts} now={now} />
      </>
    )

  const p: StatusPayload = status.payload ?? {}
  const problems = healthProblems(p, now)
  const h = p.health ?? {}
  const t = p.today ?? {}
  const v = p.v2 ?? {}

  return (
    <>
      <Hero p={p} captured={status.captured_at} now={now} />

      {problems.length > 0 && (
        <div className="problems">
          {problems.map((x) => (
            <div key={x} className="problem">
              ! {x}
            </div>
          ))}
        </div>
      )}

      <Fold
        title="Today's levels"
        summary={t.range_high != null ? `${num(t.range_low, 3)} – ${num(t.range_high, 3)}` : '—'}
        alert={stateClass(t.state) === 'state--fault'}
        defaultOpen={stateClass(t.state) === 'state--pos'}
      >
        <div className="grid grid--3">
          <Stat label="Range high" value={num(t.range_high, 3)} />
          <Stat label="Range low" value={num(t.range_low, 3)} />
          <Stat label="Side" value={t.side ?? '—'} />
          {t.entry != null && <Stat label="Entry" value={num(t.entry, 3)} />}
          {t.stop != null && <Stat label="Stop" value={num(t.stop, 3)} />}
          {t.target != null && <Stat label="Target" value={num(t.target, 3)} />}
        </div>
        {t.note && <p className="sub">{t.note}</p>}
      </Fold>

      <Fold title="v2 detail" summary={`mean ${num(v.mean_r, 2, true)}R · cost ${num(v.median_cost_ratio, 2)}`}
        alert={(v.median_cost_ratio ?? 0) >= 0.8 * (v.cost_kill ?? 2)}>
        <V2Detail p={p} />
      </Fold>

      <Fold
        title="Health"
        summary={problems.length ? `${problems.length} issue${problems.length > 1 ? 's' : ''}` : 'All good'}
        alert={problems.length > 0}
      >
        <div className="grid grid--2">
          <Stat label="Last tick" value={ago(h.last_tick_at, now)} />
          <Stat label="Ticks / 15m" value={String(h.ticks_last_15m ?? '—')} />
          <Stat label="Container up since" value={klDateTime(h.bot_started_at)} />
          <Stat label="Restarts" value={String(h.restart_count ?? '—')} tone={(h.restart_count ?? 0) > 0 ? 'neg' : undefined} />
          <Stat label="Stream drops today" value={String(h.stream_drops_today ?? '—')} tone={(h.stream_drops_today ?? 0) > 0 ? 'warn' : undefined} />
          <Stat label="IG session errors" value={String(h.ig_session_errors_today ?? '—')} tone={(h.ig_session_errors_today ?? 0) > 0 ? 'warn' : undefined} />
          <Stat label="Pricefeed candle" value={ago(h.pricefeed_last_candle_at, now)} />
          <Stat label="Watchdog ran" value={ago(h.watchdog_last_run_at, now)} />
        </div>
      </Fold>

      {(p.last_trades?.length ?? 0) > 0 && (
        <Fold
          title="Recent trades"
          summary={p.last_trades![0].r != null ? `last ${num(p.last_trades![0].r, 2, true)}R` : undefined}
        >
          <LastTrades p={p} />
        </Fold>
      )}

      {(p.calendar || p.paper) && (
        <Fold
          title="Also running"
          summary={p.paper ? `${p.paper.strategies ?? '—'} paper strategies` : undefined}
          alert={p.calendar?.ok === false}
        >
          <Extras p={p} now={now} />
        </Fold>
      )}

      <Alerts alerts={alerts} now={now} />
    </>
  )
}

function Hero({ p, captured, now }: { p: StatusPayload; captured: string; now: number }) {
  const level = freshnessLevel(ageMinutes(captured, now))
  const t = p.today ?? {}
  const v = p.v2 ?? {}
  const n = v.trades ?? 0
  const target = v.target ?? 30
  return (
    <section className={'card hero hero--' + level}>
      <div className="row-between">
        <span className={'fresh-inline fresh--' + level}>
          <span className="fresh-dot" />
          {level === 'ok' ? 'Live' : 'Stale'} · {ago(captured, now)}
        </span>
        <span className="label">FX {t.fx_day?.slice(5) ?? '—'} · USDJPY</span>
      </div>
      {level !== 'ok' && <p className={'hero-warn hero-warn--' + level}>No update for a while — the server may have stopped sending.</p>}
      <div className={'state ' + stateClass(t.state)}>{(t.state ?? 'UNKNOWN').replaceAll('_', ' ')}</div>
      {t.next_event?.label && (
        <p className="sub">
          {t.next_event.label} {klTime(t.next_event.at)} KL · {until(t.next_event.at, now)}
        </p>
      )}
      {t.open_r != null && (
        <div className={'open-r ' + (t.open_r >= 0 ? 'pos' : 'neg')}>Open {num(t.open_r, 2, true)}R</div>
      )}
      <div className="grid grid--3 hero-stats">
        <Stat label="Cum R" value={num(v.cum_r, 2, true)} tone={(v.cum_r ?? 0) >= 0 ? 'pos' : 'neg'} big />
        <Stat label={`Trades${v.phase ? ' · ' + v.phase : ''}`} value={`${n}/${target}`} big />
        <Stat label="Faults" value={String(v.faults ?? '—')} tone={(v.faults ?? 0) > 0 ? 'neg' : 'pos'} big />
      </div>
      <div className="bar">
        <div className="bar-fill" style={{ width: `${Math.min(100, (n / target) * 100)}%` }} />
      </div>
    </section>
  )
}

function V2Detail({ p }: { p: StatusPayload }) {
  const v = p.v2 ?? {}
  const kill = v.cost_kill ?? 2.0
  const costPct = v.median_cost_ratio != null ? Math.min(100, (v.median_cost_ratio / kill) * 100) : 0
  const skips = Object.entries(v.skips ?? {}).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1])
  return (
    <>
      <div className="grid grid--2">
        <Stat label="Mean R" value={num(v.mean_r, 2, true)} tone={(v.mean_r ?? 0) >= 0 ? 'pos' : 'neg'} />
        <Stat label="Exec faults" value={String(v.faults ?? '—')} hint="Kill on any" tone={(v.faults ?? 0) > 0 ? 'neg' : undefined} />
      </div>
      <div className="row-between mt">
        <span className="stat-label">Median cost ratio</span>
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
    </>
  )
}

function LastTrades({ p }: { p: StatusPayload }) {
  return (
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
        {(p.last_trades ?? []).map((r, i) => (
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
  )
}

function Extras({ p, now }: { p: StatusPayload; now: number }) {
  const c = p.calendar
  const pp = p.paper
  return (
    <>
      <div className="grid grid--2">
        {c && (
          <Stat
            label="Macro calendar"
            value={c.ok === false ? 'Needs attention' : c.next_event?.name ? `${c.next_event.name} ${until(c.next_event.at, now)}` : 'OK'}
            tone={c.ok === false ? 'warn' : undefined}
          />
        )}
        {pp && <Stat label="Paper" value={`${pp.strategies ?? '—'} strats · ${pp.signals_today ?? 0} signals`} />}
      </div>
      {c?.note && <p className="sub">{c.note}</p>}
    </>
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

export function AlertItem({ a, now, open, onToggle }: { a: BotAlert; now: number; open?: boolean; onToggle?: () => void }) {
  return (
    <li className={'alert alert--' + a.severity} onClick={onToggle}>
      <div className="row-between">
        <span className={'alert-kind kind--' + a.kind}>{KIND_LABEL[a.kind] ?? a.kind}</span>
        <span className="muted small" title={klDateTime(a.sent_at)}>
          {ago(a.sent_at, now)}
        </span>
      </div>
      <div className="alert-title">{a.title}</div>
      {a.body && onToggle && <pre className={'alert-body' + (open ? ' alert-body--open' : '')}>{a.body}</pre>}
    </li>
  )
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
          : isProblemAlert(a),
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
            <AlertItem key={a.id} a={a} now={now} open={open === a.id} onToggle={() => setOpen(open === a.id ? null : a.id)} />
          ))}
        </ul>
      )}
    </section>
  )
}
