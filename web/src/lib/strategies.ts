import type { StatusPayload, StrategyStatus } from '../types'

/**
 * Every strategy in a snapshot. Schema 2 sends `strategies: [...]`; schema 1 sends one strategy as
 * top-level v2 / today / last_trades. Look strategies up by id, never by position.
 */
export function strategiesOf(p: StatusPayload | null | undefined): StrategyStatus[] {
  if (!p) return []
  if (Array.isArray(p.strategies) && p.strategies.length) return p.strategies.filter((s) => s && typeof s.id === 'string')
  if (!p.v2 && !p.today && !p.last_trades) return []
  return [{ id: 'v2', name: 'USDJPY v2', instrument: 'USDJPY', mode: 'demo', ...(p.v2 ?? {}), today: p.today, last_trades: p.last_trades }]
}

export const strategyName = (s: StrategyStatus) => s.name ?? s.id
export const findStrategy = (list: StrategyStatus[], id: string) => list.find((s) => s.id === id) ?? null

/** A finite number, or null for anything missing or malformed. */
export const fin = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/**
 * What goes where. Until v3 exists nothing changes: every strategy is active, v2 first.
 * With v3: v3 leads, v2 (and anything marked finished) moves below as final results.
 */
export function layoutOf(p: StatusPayload | null | undefined): { v3: boolean; active: StrategyStatus[]; main: StrategyStatus | null; finished: StrategyStatus[] } {
  const list = strategiesOf(p)
  const v3 = findStrategy(list, 'v3')
  if (!v3) return { v3: false, active: list, main: findStrategy(list, 'v2') ?? list[0] ?? null, finished: [] }
  const done = (s: StrategyStatus) => s.id !== 'v3' && (s.id === 'v2' || s.status === 'finished')
  return { v3: true, active: [v3, ...list.filter((s) => s.id !== 'v3' && !done(s))], main: v3, finished: list.filter(done) }
}

/** The colour rules that start with v3: red = unreviewed faults or the R stop; amber = incidents. */
export const unreviewed = (s: StrategyStatus) => Math.max(0, fin(s.faults_unresolved) ?? 0)
export const strategyTone = (s: StrategyStatus): 'red' | 'amber' | 'ok' => (unreviewed(s) > 0 || s.r_stop_hit === true ? 'red' : s.incidents_amber === true ? 'amber' : 'ok')

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
/** -20.0 → "-20R" */
export const stopLabel = (s: StrategyStatus) => (fin(s.r_stop) != null ? `Stop at ${s.r_stop}R` : 'R stop')

/** Faults per strategy, v2-only rule: every fault counts toward the Phase 1 kill rule, reviewed or not. */
export function faultList(p: StatusPayload | null | undefined): { name: string; faults: number; unresolved: number | null }[] {
  return strategiesOf(p)
    .filter((s) => (s.faults ?? 0) > 0)
    .map((s) => ({ name: strategyName(s), faults: s.faults ?? 0, unresolved: s.faults_unresolved ?? null }))
}

/** One line per strategy problem, for Home's "needs you" and the Health count. */
export function strategyIssues(p: StatusPayload | null | undefined): { level: 'warn' | 'crit'; text: string }[] {
  const { v3, active, finished } = layoutOf(p)
  if (!v3) return faultList(p).map((f) => ({ level: 'crit', text: `${f.name}: ${f.faults} execution fault${f.faults > 1 ? 's' : ''} — kill rule` }))
  const out: { level: 'warn' | 'crit'; text: string }[] = []
  for (const s of [...active, ...finished]) {
    if (unreviewed(s) > 0) out.push({ level: 'crit', text: `${strategyName(s)}: ${plural(unreviewed(s), 'unreviewed fault')}` })
    if (s.r_stop_hit === true) out.push({ level: 'crit', text: `${strategyName(s)}: ${stopLabel(s)} is hit` })
  }
  for (const s of active)
    if (s.incidents_amber === true) out.push({ level: 'warn', text: `${strategyName(s)}: ${fin(s.incidents) != null ? plural(s.incidents!, 'incident') : 'incidents'} in the last 30 trades` })
  return out
}

/** Day states and skip codes in words. */
const WORDS: Record<string, string> = { RESOLVING: 'Checking the order with IG', IG_HOLIDAY: 'IG holiday' }
export const codeText = (code: string): string | null => WORDS[code.trim().toUpperCase().replaceAll(' ', '_')] ?? null
