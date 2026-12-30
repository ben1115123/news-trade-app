import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import type { BotAlert, BotStatusRow, StatusPayload } from '../types'
import { forget, recall, remember } from './cache'
import { fxClosed } from './marketHours'
import { strategyIssues } from './strategies'

export const STALE_WARN_MIN = 10
export const STALE_CRIT_MIN = 30

export type BotData = {
  allowed: boolean | null // null = still checking
  status: BotStatusRow | null
  alerts: BotAlert[]
  loaded: boolean
  error: string | null // the last refresh failed; status and alerts keep the last good copy
}

const ALERT_COLS = 'id,sent_at,kind,severity,title,body,type,source,fields,telegram_text'
const KEY = 'bot:'

// Bot data is private: drop the in-memory copy as soon as anyone signs out.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') forget(KEY)
})

/** Newest first, one row per id (Realtime and a refresh can both deliver the same message). */
export function mergeAlerts(fresh: BotAlert[], old: BotAlert[], limit: number): BotAlert[] {
  const byId = new Map<number, BotAlert>()
  for (const a of [...old, ...fresh]) byId.set(a.id, a)
  return [...byId.values()].sort((a, b) => Date.parse(b.sent_at) - Date.parse(a.sent_at) || b.id - a.id).slice(0, limit)
}

/** Live bot status + alerts for a signed-in user. Pass enabled=false when signed out. */
export function useBot(enabled: boolean, alertLimit = 60): BotData {
  const [allowed, setAllowed] = useState<boolean | null>(() => recall<boolean>(KEY + 'allowed') ?? null)
  const [status, setStatus] = useState<BotStatusRow | null>(() => recall<BotStatusRow>(KEY + 'status') ?? null)
  const [alerts, setAlerts] = useState<BotAlert[]>(() => (recall<BotAlert[]>(KEY + 'alerts') ?? []).slice(0, alertLimit))
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(() => recall(KEY + 'status') !== undefined)
  const newestId = useRef(0) // 0 until a whole list has loaded

  const putStatus = useCallback((row: BotStatusRow | null) => setStatus(remember(KEY + 'status', row)), [])
  const putAlerts = useCallback(
    (fresh: BotAlert[], replace = false) =>
      setAlerts((prev) => {
        const next = mergeAlerts(fresh, replace ? [] : prev, alertLimit)
        // Bot asks for more messages than Home: add to the longer list rather than replacing it.
        remember(KEY + 'alerts', mergeAlerts(next, recall<BotAlert[]>(KEY + 'alerts') ?? [], 120))
        return next
      }),
    [alertLimit],
  )

  /** full = the whole message list; otherwise only messages newer than the newest one we have. */
  const refresh = useCallback(
    async (full: boolean) => {
      const list = supabase.from('bot_alerts').select(ALERT_COLS).order('sent_at', { ascending: false }).limit(alertLimit)
      const [s, a] = await Promise.all([
        supabase.from('bot_status').select('id,captured_at,received_at,payload').order('captured_at', { ascending: false }).limit(1),
        full || !newestId.current ? list : list.gt('id', newestId.current),
      ])
      if (s.error || a.error) setError((s.error ?? a.error)!.message)
      else {
        setError(null)
        putStatus((s.data?.[0] as BotStatusRow) ?? null)
        const got = (a.data as BotAlert[]) ?? []
        putAlerts(got, full || !newestId.current)
        newestId.current = Math.max(newestId.current, ...got.map((x) => x.id))
      }
      setLoaded(true)
    },
    [alertLimit, putStatus, putAlerts],
  )

  // Only a clear "no" from the server means no access; a failed check is retried.
  useEffect(() => {
    if (!enabled) {
      setAllowed(null)
      return
    }
    let retry: ReturnType<typeof setTimeout> | undefined
    let gone = false
    const check = async () => {
      const { data, error } = await supabase.rpc('am_i_allowed')
      if (gone) return
      if (error) {
        setError(error.message)
        setLoaded(true)
        retry = setTimeout(check, 10_000)
      } else {
        setError(null)
        setAllowed(remember(KEY + 'allowed', Boolean(data)))
      }
    }
    check()
    return () => {
      gone = true
      clearTimeout(retry)
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled || !allowed) return
    refresh(true)
    const poll = setInterval(() => document.visibilityState === 'visible' && refresh(false), 60_000)
    const onVisible = () => document.visibilityState === 'visible' && refresh(true)
    document.addEventListener('visibilitychange', onVisible)
    const ch = supabase
      .channel('bot-live-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bot_status' }, (p) => putStatus(p.new as BotStatusRow))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bot_alerts' }, (p) => putAlerts([p.new as BotAlert]))
      .subscribe()
    return () => {
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(ch)
    }
  }, [enabled, allowed, refresh, putStatus, putAlerts])

  return { allowed, status, alerts, loaded, error }
}

export function ageMinutes(captured: string | null | undefined, now: number): number {
  if (!captured) return Infinity
  const t = Date.parse(captured)
  return Number.isFinite(t) ? (now - t) / 60000 : Infinity
}

export function freshnessLevel(ageMin: number): 'ok' | 'warn' | 'crit' {
  return ageMin >= STALE_CRIT_MIN ? 'crit' : ageMin >= STALE_WARN_MIN ? 'warn' : 'ok'
}

export function isProblemAlert(a: BotAlert): boolean {
  return a.severity !== 'info' || a.kind === 'error' || a.kind === 'watchdog'
}

/** Human-readable list of health problems in a snapshot. Empty = all good. */
/**
 * Price-tick freshness. health.last_tick_at is the START of the newest 15-min TICKS slot
 * (:00/:15/:30/:45), so 0–14 min old is normal. Same rule as the feed watchdog: alarm on a
 * slot with 0 ticks, or when the newest slot is over 35 min old (two slots missed). Judged
 * against the snapshot's own time (a stale snapshot has its own warning); off while FX is closed.
 */
export function tickHealth(p: StatusPayload, now: number): { level: 'ok' | 'warn' | 'crit' | 'idle'; text: string } {
  const h = p.health ?? {}
  const at = p.generated_at ? Date.parse(p.generated_at) : now
  if (fxClosed(at)) return { level: 'idle', text: 'FX market closed' }
  if (h.ticks_last_15m === 0) return { level: 'crit', text: 'No price ticks in the last 15-min slot' }
  if (!h.last_tick_at) return { level: 'idle', text: '' }
  const lag = (at - Date.parse(h.last_tick_at)) / 60000
  if (lag > 35) return { level: 'crit', text: `No price ticks for ${Math.round(lag)} min` }
  if (lag > 20) return { level: 'warn', text: `Price ticks ${Math.round(lag)} min behind` }
  return { level: 'ok', text: `${h.ticks_last_15m ?? '—'} ticks in the last slot` }
}

export const healthProblems = (p: StatusPayload, now: number): string[] => healthIssues(p, now).map((i) => i.text)

/** Everything wrong in a snapshot. `strategy` marks the ones that have their own banner or card on Bot. */
export function healthIssues(p: StatusPayload, now: number): { text: string; level: 'warn' | 'crit'; strategy: boolean }[] {
  const h = p.health ?? {}
  const out: { text: string; level: 'warn' | 'crit'; strategy: boolean }[] = []
  const add = (text: string) => out.push({ text, level: 'warn', strategy: false })
  const t = tickHealth(p, now)
  if (t.level !== 'ok' && t.level !== 'idle') add(t.text)
  if ((h.restart_count ?? 0) > 0) add(`Bot restarted ${h.restart_count}×`)
  if ((h.ig_session_errors_today ?? 0) > 0) add(`${h.ig_session_errors_today} IG session errors today`)
  // One or two recovered drops a day are normal; flag only when it keeps happening.
  if ((h.stream_drops_today ?? 0) >= 3) add(`${h.stream_drops_today} stream drops today`)
  for (const i of strategyIssues(p)) out.push({ ...i, strategy: true })
  if (p.calendar?.ok === false) add('Macro calendar needs attention')
  return out
}

export function stateClass(state?: string): string {
  if (!state) return 'state--idle'
  if (state === 'IN POSITION' || state === 'IN_POSITION') return 'state--pos'
  if (state === 'ARMED' || state === 'EXITING' || state === 'RESOLVING') return 'state--armed'
  if (state === 'COLLECTING') return 'state--collect'
  if (state === 'REJECTED' || state === 'FILL_UNKNOWN' || state.includes('STUCK')) return 'state--fault'
  return 'state--idle'
}
