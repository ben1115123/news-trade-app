import { useEffect, useRef, useState } from 'react'
import { SUPABASE_URL } from '../supabase'
import type { NbaGame, NbaSide } from '../types'

// Any day's games, one game's box score, one team's page — via the nba-data edge function
// (cached server-side; live games refresh every 15 s).
export type DayData = { date: string; games: NbaGame[] }
export type TeamStat = { name: string; label: string; value: string }
export type BoxAthlete = { id: string; name: string; short: string; pos: string | null; jersey: string | null; headshot: string | null; starter: boolean; dnp: boolean; reason: string | null; stats: string[] }
export type GameDetail = NbaGame & {
  teamStats: { id: string; abbr: string; stats: TeamStat[] }[]
  players: { id: string; abbr: string; labels: string[]; athletes: BoxAthlete[] }[]
  venue: string | null
  city: string | null
  attendance: string | null
  recap: string | null
  series: string | null
}
export type TeamGame = { id: string; date: string; state: 'pre' | 'in' | 'post'; detail: string; home: boolean; us: number | null; them: number | null; win: boolean | null; opp: { id: string | null; abbr: string; name: string; logo: string | null }; broadcast: string | null }
export type RosterPlayer = { id: string; name: string; short: string; jersey: string | null; pos: string | null; headshot: string | null; age: number | null; height: string | null; weight: string | null; exp: number | null; college: string | null; injury: { status: string | null; detail: string | null } | null }
export type TeamPageData = {
  id: string; abbr: string; name: string; short: string; location: string; color: string | null; alt: string | null; logo: string | null
  record: string | null; home: string | null; road: string | null; streak: string | null; ppg: string | null; oppg: string | null; diff: string | null
  season: string | null; games: TeamGame[]; players: RosterPlayer[]; coach: string | null
}
export type { NbaSide }

const memo = new Map<string, { at: number; data: unknown }>()

async function fetchNba<T>(query: string): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/nba-data?${query}`)
  if (!r.ok) {
    let msg = `HTTP ${r.status}`
    try {
      msg = (await r.json()).error ?? msg
    } catch {
      /* not JSON: keep the status */
    }
    throw new Error(msg)
  }
  return (await r.json()) as T
}

/** Loads one nba-data query; shows the last copy at once, refreshes every `liveMs` while `isLive(data)`. */
export function useNba<T>(query: string | null, isLive?: (d: T) => boolean, liveMs = 15_000) {
  const hit = query ? (memo.get(query)?.data as T | undefined) : undefined
  const [data, setData] = useState<T | null>(hit ?? null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(!hit)
  const live = useRef(false)

  useEffect(() => {
    if (!query) return
    let cancelled = false
    const cached = memo.get(query)?.data as T | undefined
    setData(cached ?? null)
    setLoading(!cached)
    setError(null)
    const load = () =>
      fetchNba<T>(query)
        .then((d) => {
          if (cancelled) return
          memo.set(query, { at: Date.now(), data: d })
          setData(d)
          setError(null)
          live.current = !!isLive?.(d)
        })
        .catch((e) => !cancelled && setError(String(e.message ?? e)))
        .finally(() => !cancelled && setLoading(false))
    load()
    const id = setInterval(() => live.current && document.visibilityState === 'visible' && load(), liveMs)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [query]) // eslint-disable-line react-hooks/exhaustive-deps

  return { data, error, loading }
}

/** US Eastern date (YYYYMMDD) whose games are played on a given Kuala Lumpur day (KL is 12-13 h ahead). */
export function etDateForKlDay(klDay: string): string {
  const d = new Date(klDay + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10).replaceAll('-', '')
}
