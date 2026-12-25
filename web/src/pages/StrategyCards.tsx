import { motion } from 'motion/react'
import { Flag } from '@phosphor-icons/react/dist/csr/Flag'
import { Siren } from '@phosphor-icons/react/dist/csr/Siren'
import type { StrategyStatus } from '../types'
import { codeText, fin, plural, stopLabel, strategyName, unreviewed } from '../lib/strategies'
import { num } from '../lib/time'
import { CountUp, EASE } from '../components/motion'

/* Cards used once a v3 entry exists. Every field is optional: a missing one drops its line. */

const KL = 'Asia/Kuala_Lumpur'
const day = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: KL }) : null
}
const rTone = (r: number) => (r > 0 ? ' tone-pos' : r < 0 ? ' tone-neg' : '')
const words = (k: string) => codeText(k) ?? k.charAt(0) + k.slice(1).toLowerCase().replaceAll('_', ' ')

/** Red banners: unreviewed faults, and the R stop. */
export function RedBanners({ list }: { list: StrategyStatus[] }) {
  const items: { key: string; title: string; text: string | null }[] = []
  for (const s of list) {
    const n = unreviewed(s)
    const total = fin(s.faults)
    if (n > 0) items.push({ key: s.id + ':fault', title: `${strategyName(s)}: ${plural(n, 'unreviewed fault')}`, text: total != null ? `${plural(total, 'execution fault')} since the start` : null })
    if (s.r_stop_hit === true) items.push({ key: s.id + ':stop', title: `${strategyName(s)}: ${stopLabel(s)} is hit`, text: fin(s.cum_r) != null ? `Cumulative result ${num(s.cum_r, 2, true)}R` : null })
  }
  return (
    <>
      {items.map((x) => (
        <motion.div key={x.key} className="glass glass--danger bot-fault" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 28 }}>
          <Siren size={30} weight="fill" />
          <div>
            <b>{x.title}</b>
            {x.text && <span>{x.text}</span>}
          </div>
        </motion.div>
      ))}
    </>
  )
}

function Row({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'red' | 'amber' }) {
  return (
    <div className={'info-row' + (tone ? ` info-row--${tone}` : '')}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  )
}

function Totals({ s, target }: { s: StrategyStatus; target: number | null }) {
  const trades = fin(s.trades)
  const cum = fin(s.cum_r)
  const mean = fin(s.mean_r)
  if (trades == null && cum == null) return null
  return (
    <div className="bot-v2-top">
      {trades != null && (
        <div>
          <div className="bot-big num">
            <CountUp value={trades} />
            {target != null && <span className="muted">/{target}</span>}
          </div>
          <div className="small muted">{s.status === 'finished' || s.id === 'v2' ? 'trades' : target != null ? 'trades to the next checkpoint' : 'trades'}</div>
        </div>
      )}
      {cum != null && (
        <div style={{ textAlign: 'right', marginLeft: 'auto' }}>
          <div className={'bot-big num' + rTone(cum)}>
            <CountUp value={cum} decimals={2} prefix={cum > 0 ? '+' : ''} />R
          </div>
          <div className="small muted">cumulative{mean != null ? ` · mean ${num(mean, 2, true)}R` : ''}</div>
        </div>
      )}
    </div>
  )
}

function faultRow(s: StrategyStatus) {
  const total = fin(s.faults)
  const open = unreviewed(s)
  if (total == null && open === 0) return null
  const n = total ?? open
  const value = open >= n && open > 0 ? `${open} unreviewed` : open > 0 ? `${n}, ${open} unreviewed` : n > 0 && fin(s.faults_unresolved) === 0 ? `${n} reviewed` : n
  return <Row label="Execution faults" value={value} tone={open > 0 ? 'red' : undefined} />
}

function Skips({ s }: { s: StrategyStatus }) {
  const skips = Object.entries(s.skips ?? {}).filter(([, c]) => (fin(c) ?? 0) > 0)
  if (!skips.length) return null
  return (
    <div className="bot-v2-foot strat-skips">
      {skips.map(([k, c]) => (
        <span key={k} className="pill pill--dtd">
          {words(k)} × {c}
        </span>
      ))}
    </div>
  )
}

/** False when a snapshot sent nothing to put in the card, so no empty box is drawn. */
const hasNumbers = (s: StrategyStatus) =>
  [s.trades, s.cum_r, s.r_stop, s.faults, s.faults_unresolved, s.incidents, s.incidents_total, s.other_refusals, s.median_cost_ratio].some((v) => fin(v) != null) ||
  s.r_stop_hit === true || s.incidents_amber === true || Boolean(day(s.started_at) ?? day(s.finished_at)) || Object.values(s.skips ?? {}).some((c) => (fin(c) ?? 0) > 0)

/** The running strategy: progress to the next checkpoint, the R stop, incidents, faults and skips. */
export function RunningCard({ s }: { s: StrategyStatus }) {
  if (!hasNumbers(s)) return null
  const trades = fin(s.trades)
  const target = fin(s.target)
  const checkpoints = (Array.isArray(s.checkpoints) ? s.checkpoints : []).filter((c) => fin(c) != null)
  const cost = fin(s.median_cost_ratio)
  const hit = s.r_stop_hit
  const started = day(s.started_at)
  const note = [s.phase, s.mode, s.status && s.status !== 'running' ? s.status : null].filter(Boolean).join(' · ')
  return (
    <section className="section">
      <div className="sec-head">
        <h2 className="h2">{strategyName(s)}</h2>
        {note && <span className="sec-note strat-note">{note}</span>}
      </div>
      <div className="glass bot-card">
        <Totals s={s} target={target} />
        {trades != null && target != null && target > 0 && (
          <div className="bot-bar">
            <motion.span initial={{ width: 0 }} animate={{ width: `${Math.min(100, (trades / target) * 100)}%` }} transition={{ duration: 0.8, ease: EASE }} />
          </div>
        )}
        {checkpoints.length > 0 && (
          <div className="strat-checks" aria-label="Checkpoints">
            <span className="small muted">Checkpoints</span>
            {checkpoints.map((c) => (
              <span key={c} className={'strat-check' + (trades != null && trades >= c ? ' done' : c === target ? ' next' : '')}>
                {c}
              </span>
            ))}
          </div>
        )}
        <div className="strat-rows">
          {(fin(s.r_stop) != null || hit === true) && <Row label={stopLabel(s)} value={hit === true ? 'Hit' : hit === false ? 'Not hit' : ''} tone={hit === true ? 'red' : undefined} />}
          {faultRow(s)}
          {(fin(s.incidents) != null || s.incidents_amber === true) && (
            <Row label="Incidents, last 30 trades" value={fin(s.incidents) ?? 'Check'} tone={s.incidents_amber === true ? 'amber' : undefined} />
          )}
          {fin(s.incidents_total) != null && <Row label="Incidents since the start" value={s.incidents_total} />}
          {fin(s.other_refusals) != null && <Row label="Other refusals since the start" value={s.other_refusals} />}
          {cost != null && <Row label="Median cost ratio" value={num(cost, 2)} />}
          {started && <Row label="Started" value={started} />}
        </div>
        <Skips s={s} />
      </div>
    </section>
  )
}

/** A strategy that is over: its final numbers, quieter than the running one. */
export function FinishedCard({ s }: { s: StrategyStatus }) {
  const cost = fin(s.median_cost_ratio)
  const kill = fin(s.cost_kill)
  const ended = day(s.finished_at)
  return (
    <section className="section">
      <div className="sec-head">
        <h2 className="h2">{strategyName(s)}</h2>
        <span className="pill pill--dtd strat-done">
          <Flag size={11} weight="fill" /> Finished
        </span>
      </div>
      {hasNumbers(s) && <div className="glass bot-card strat-finished">
        <Totals s={s} target={fin(s.target)} />
        <div className="strat-rows">
          {ended && <Row label="Finished on" value={ended} />}
          {faultRow(s)}
          {cost != null && <Row label="Median cost ratio" value={`${num(cost, 2)}${kill != null ? ` (kill at ${num(kill, 1)})` : ''}`} />}
        </div>
        <Skips s={s} />
      </div>}
    </section>
  )
}
