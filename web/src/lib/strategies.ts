import type { StatusPayload, StrategyStatus } from '../types'

/**
 * Every strategy in a snapshot. Schema 2 sends `strategies: [...]`; schema 1 (what the pusher
 * handover describes today) sends one strategy as top-level v2 / today / last_trades.
 * Screens only ever use this, so adding a second strategy needs no app change.
 */
export function strategiesOf(p: StatusPayload | null | undefined): StrategyStatus[] {
  if (!p) return []
  if (Array.isArray(p.strategies) && p.strategies.length) return p.strategies.filter((s) => s && typeof s.id === 'string')
  if (!p.v2 && !p.today && !p.last_trades) return []
  return [{ id: 'v2', name: 'USDJPY v2', instrument: 'USDJPY', mode: 'demo', ...(p.v2 ?? {}), today: p.today, last_trades: p.last_trades }]
}

export const strategyName = (s: StrategyStatus) => s.name ?? s.id

/** Faults across all strategies (each counts toward its own kill rule). */
export function faultList(p: StatusPayload | null | undefined): { name: string; faults: number; unresolved: number | null }[] {
  return strategiesOf(p)
    .filter((s) => (s.faults ?? 0) > 0)
    .map((s) => ({ name: strategyName(s), faults: s.faults ?? 0, unresolved: s.faults_unresolved ?? null }))
}
