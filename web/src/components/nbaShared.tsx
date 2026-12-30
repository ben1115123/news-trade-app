import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CountUp, EASE } from './motion'
import { recall, remember } from '../lib/cache'
import { sizedLogo, teamLogo } from '../lib/logos'
import { ago } from '../lib/time'
import { useNow } from '../lib/useNow'
import { supabase } from '../supabase'
import type { Injury, NbaGame, NbaLeader, NbaSide, Scoreboard } from '../types'

/* Pieces shared by Home and the NBA pages, kept apart so Home doesn't have to load the NBA pages. */

const KL = 'Asia/Kuala_Lumpur'

type Snap<T> = { data: T; updated_at: string }

/**
 * Reads one nba_snapshot row and keeps it current: Realtime pushes each change (the 15-second
 * live job only writes when a score actually changes), the app re-reads when the phone wakes,
 * and while a game is live it also polls every 20 s as a safety net.
 */
export function useSnapshot<T>(kind: 'scoreboard' | 'standings' | 'injuries') {
  const [data, setData] = useState<T | null>(() => recall<Snap<T>>('nba:' + kind)?.data ?? null)
  const [updated, setUpdated] = useState<string | null>(() => recall<Snap<T>>('nba:' + kind)?.updated_at ?? null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => {
    supabase
      .from('nba_snapshot')
      .select('data,updated_at')
      .eq('kind', kind)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) setError(error.message)
        else if (data) {
          setError(null)
          remember('nba:' + kind, data as Snap<T>)
          setUpdated((prev) => {
            if (prev !== data.updated_at) setData(data.data as T)
            return data.updated_at as string
          })
        }
      })
  }, [kind])

  useEffect(() => {
    load()
    const ch = supabase
      .channel(`snap-${kind}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nba_snapshot', filter: `kind=eq.${kind}` }, () => load())
      .subscribe()
    const onWake = () => document.visibilityState === 'visible' && load()
    document.addEventListener('visibilitychange', onWake)
    return () => {
      supabase.removeChannel(ch)
      document.removeEventListener('visibilitychange', onWake)
    }
  }, [kind, load])

  const live = kind === 'scoreboard' && hasLive(data as Scoreboard | null)
  useEffect(() => {
    if (!live) return
    const id = setInterval(() => document.visibilityState === 'visible' && load(), 20_000)
    return () => clearInterval(id)
  }, [live, load])

  return { data, updated, error, live }
}

function hasLive(sb: Scoreboard | null) {
  if (!sb) return false
  return [...(sb.yesterday?.games ?? []), ...(sb.today?.games ?? [])].some((g) => g.state === 'in')
}


export const klDay = (d: Date | string) => new Date(d).toLocaleDateString('en-CA', { timeZone: KL })

export const logoOf = (s: NbaSide, px?: number) => sizedLogo(s.logo, px) ?? teamLogo(s.abbr, px)

const periodName = (i: number) => (i < 4 ? `Q${i + 1}` : i === 4 ? 'OT' : `${i - 3}OT`)

/** Smaller ESPN headshot via its image resizer, so a long list stays light. */
function headshotSrc(href: string | null | undefined) {
  if (!href) return null
  try {
    const u = new URL(href)
    if (u.hostname !== 'a.espncdn.com') return href
    return `https://a.espncdn.com/combiner/i?img=${encodeURIComponent(u.pathname)}&w=110&h=80&scale=crop&cquality=60`
  } catch {
    return null
  }
}

export function Headshot({ href, team, size = 46 }: { href: string | null | undefined; team: string; size?: number }) {
  const [src, setSrc] = useState(headshotSrc(href) ?? teamLogo(team))
  const [isLogo, setIsLogo] = useState(!href)
  return (
    <span className={'headshot' + (isLogo ? ' headshot--logo' : '')} style={{ width: size, height: size }}>
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => {
          if (!isLogo) {
            setIsLogo(true)
            setSrc(teamLogo(team))
          }
        }}
      />
    </span>
  )
}


/** A score that counts to its new value and pops with a "+2"/"+3" when it goes up. */
export function Score({ value, big = false }: { value: number | null; big?: boolean }) {
  const prev = useRef(value)
  const [bump, setBump] = useState<{ n: number; key: number } | null>(null)
  useEffect(() => {
    if (value != null && prev.current != null && value > prev.current) {
      setBump({ n: value - prev.current, key: Date.now() })
      const t = setTimeout(() => setBump(null), 1600)
      prev.current = value
      return () => clearTimeout(t)
    }
    prev.current = value
  }, [value])
  if (value == null) return <span>–</span>
  return (
    <span className="score">
      <motion.span
        key={bump?.key ?? 'base'}
        className="score-val"
        initial={bump ? { scale: 1.28, color: '#67E8F9', textShadow: '0 0 18px rgba(103,232,249,0.9)' } : false}
        animate={{ scale: 1, color: 'currentColor', textShadow: '0 0 0px rgba(103,232,249,0)' }}
        transition={{ type: 'spring', stiffness: 380, damping: 18 }}
      >
        {big ? <CountUp value={value} duration={0.5} /> : value}
      </motion.span>
      <AnimatePresence>
        {bump && (
          <motion.span
            key={bump.key}
            className={'score-bump' + (big ? ' score-bump--big' : '')}
            initial={{ opacity: 0, y: 6, scale: 0.8 }}
            animate={{ opacity: 1, y: -10, scale: 1 }}
            exit={{ opacity: 0, y: -22 }}
            transition={{ duration: 0.45, ease: EASE }}
          >
            +{bump.n}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}

/** "updated 8s ago" that ticks every second while a game is live. */
export function SyncedAgo({ at }: { at: string | null }) {
  const now = useNow(1000)
  if (!at) return null
  const s = Math.max(0, Math.round((now - Date.parse(at)) / 1000))
  return <span className="synced">{s < 60 ? `updated ${s}s ago` : `updated ${ago(at, now)}`}</span>
}

export function Section({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="sec-head">
        <h2 className="h2">{title}</h2>
        {action ?? (note && <span className="small muted">{note}</span>)}
      </div>
      {children}
    </section>
  )
}

export function QuarterTable({ g }: { g: NbaGame }) {
  const a = g.away.linescores ?? []
  const h = g.home.linescores ?? []
  const n = Math.max(4, a.length, h.length)
  if (!a.length && !h.length) return null
  const cols = `44px repeat(${n}, 1fr) 46px`
  const row = (s: NbaSide, ls: number[]) => (
    <div className="q-row" style={{ gridTemplateColumns: cols }}>
      <span className="q-team">{s.abbr}</span>
      {Array.from({ length: n }, (_, i) => {
        const v = ls[i]
        const other = (s === g.away ? h : a)[i]
        const won = v != null && other != null && v > other
        const current = g.state === 'in' && i === (g.period ?? 0) - 1
        return (
          <span key={i} className={(won ? 'q-won' : v == null ? 'muted' : '') + (current ? ' q-now' : '')}>
            {v ?? '–'}
          </span>
        )
      })}
      <span className="q-total">{s.score ?? '–'}</span>
    </div>
  )
  return (
    <div className="qtable">
      <div className="q-row q-head" style={{ gridTemplateColumns: cols }}>
        <span />
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className={g.state === 'in' && i === (g.period ?? 0) - 1 ? 'q-now-h' : ''}>
            {periodName(i)}
          </span>
        ))}
        <span>T</span>
      </div>
      {row(g.away, a)}
      {row(g.home, h)}
    </div>
  )
}

export function Leaders({ g, compact = false }: { g: NbaGame; compact?: boolean }) {
  const one = (s: NbaSide) => {
    const p = s.leaders?.pts ?? (s.top_scorer ? { name: s.top_scorer.name, value: s.top_scorer.pts, headshot: null } : null)
    if (!p) return null
    const extra = (l: NbaLeader, unit: string) => (l && l.name === p.name ? ` · ${l.value} ${unit}` : '')
    return (
      <div className="leader">
        <Headshot href={p.headshot} team={s.abbr} size={compact ? 34 : 40} />
        <div style={{ minWidth: 0 }}>
          <div className="leader-name">{p.name}</div>
          <div className="leader-line">
            <b>{p.value}</b> pts{extra(s.leaders?.reb ?? null, 'reb')}
            {extra(s.leaders?.ast ?? null, 'ast')}
          </div>
        </div>
      </div>
    )
  }
  const a = one(g.away)
  const h = one(g.home)
  if (!a && !h) return null
  return (
    <div className={'leaders' + (compact ? ' leaders--compact' : '')}>
      {a}
      {h}
    </div>
  )
}

type Avail = { label: string; tone: 'out' | 'doubt' | 'q' | 'prob' | 'dtd' }

/** ESPN only says Out or Day-To-Day; the reporter's note usually says how likely they are to play. */
export function availability(i: Injury): Avail {
  const n = (i.note ?? '').toLowerCase()
  if (/\bprobable\b/.test(n)) return { label: 'Probable', tone: 'prob' }
  if (/\bquestionable\b|game-time decision/.test(n)) return { label: 'Questionable', tone: 'q' }
  if (/\bdoubtful\b/.test(n)) return { label: 'Doubtful', tone: 'doubt' }
  if (i.status.toLowerCase() === 'out') return { label: 'Out', tone: 'out' }
  return { label: 'Day-to-day', tone: 'dtd' }
}


export function returnLabel(i: Injury, now: number) {
  if (!i.return_date) return null
  const today = klDay(new Date(now))
  if (i.return_date <= today) return null
  const days = Math.round((Date.parse(i.return_date) - Date.parse(today)) / 86_400_000)
  const date = new Date(i.return_date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return days <= 14 ? `Back ~${date}` : `Back ~${date} (${Math.round(days / 7)} wk)`
}
