import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import type { BotAlert, BotStatusRow, StatusPayload } from '../types'
import { faultList } from './strategies'

export const STALE_WARN_MIN = 10
export const STALE_CRIT_MIN = 30

export type BotData = {
  allowed: boolean | null // null = still checking
  status: BotStatusRow | null
  alerts: BotAlert[]
  loaded: boolean
  error: string | null
}

/** Live bot status + alerts for a signed-in user. Pass enabled=false when signed out. */
export function useBot(enabled: boolean, alertLimit = 60): BotData {
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [status, setStatus] = useState<BotStatusRow | null>(null)
  const [alerts, setAlerts] = useState<BotAlert[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)

  const refresh = useCallback(async () => {
    const [s, a] = await Promise.all([
      supabase
        .from('bot_status')
        .select('id,captured_at,received_at,payload')
        .order('captured_at', { ascending: false })
        .limit(1),
      supabase
        .from('bot_alerts')
        .select('id,sent_at,kind,severity,title,body,type,source,fields,telegram_text')
        .order('sent_at', { ascending: false })
        .limit(alertLimit),
    ])
    if (s.error || a.error) setError((s.error ?? a.error)!.message)
    else {
      setError(null)
      setStatus((s.data?.[0] as BotStatusRow) ?? null)
      setAlerts((a.data as BotAlert[]) ?? [])
    }
    setLoaded(true)
  }, [alertLimit])

  useEffect(() => {
    if (!enabled) {
      setAllowed(null)
      return
    }
    supabase.rpc('am_i_allowed').then(({ data }) => setAllowed(Boolean(data)))
  }, [enabled])

  useEffect(() => {
    if (!enabled || !allowed) return
    refresh()
    const poll = setInterval(refresh, 60_000)
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    const ch = supabase
      .channel('bot-live-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bot_status' }, (p) =>
        setStatus(p.new as BotStatusRow),
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bot_alerts' }, (p) =>
        setAlerts((prev) => [p.new as BotAlert, ...prev].slice(0, alertLimit)),
      )
      .subscribe()
    return () => {
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(ch)
    }
  }, [enabled, allowed, refresh, alertLimit])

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
export function healthProblems(p: StatusPayload, now: number): string[] {
  const h = p.health ?? {}
  const out: string[] = []
  if (h.last_tick_at) {
    const m = (now - Date.parse(h.last_tick_at)) / 60000
    if (m > 5) out.push(`No ticks for ${Math.round(m)}m`)
  }
  if ((h.restart_count ?? 0) > 0) out.push(`Bot restarted ${h.restart_count}×`)
  if ((h.ig_session_errors_today ?? 0) > 0) out.push(`${h.ig_session_errors_today} IG session errors today`)
  // One or two recovered drops a day are normal; flag only when it keeps happening.
  if ((h.stream_drops_today ?? 0) >= 3) out.push(`${h.stream_drops_today} stream drops today`)
  for (const f of faultList(p)) out.push(`${f.name}: ${f.faults} execution fault${f.faults > 1 ? 's' : ''} — kill rule`)
  if (p.calendar?.ok === false) out.push('Macro calendar needs attention')
  return out
}

export function stateClass(state?: string): string {
  if (!state) return 'state--idle'
  if (state === 'IN POSITION' || state === 'IN_POSITION') return 'state--pos'
  if (state === 'ARMED' || state === 'EXITING') return 'state--armed'
  if (state === 'COLLECTING') return 'state--collect'
  if (state === 'REJECTED' || state === 'FILL_UNKNOWN' || state.includes('STUCK')) return 'state--fault'
  return 'state--idle'
}
