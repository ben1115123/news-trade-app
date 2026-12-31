import type { BotAlert, StatusPayload } from '../types'
import { fxClosed, fxHoliday } from './marketHours'
import { tickHealth } from './useBot'

/**
 * Turns bot_alerts rows (old 2026-12-11 shape or the 2026-12-17 handover shape) into feed events,
 * and works out which senders have gone quiet. Pure functions — unit-testable, no React.
 */

export type EventType =
  | 'trade.opened'
  | 'trade.closed'
  | 'bot.error'
  | 'summary.daily'
  | 'watchdog.price_stall'
  | 'watchdog.calendar_alert'
  | 'watchdog.calendar_info'
  | 'watchdog.dropped_alert'
  | 'watchdog.test'
  | 'day.skip'
  | 'pusher.online'
  | 'pusher.stale'
  | 'pusher.recovered'
  | 'bot.warning'
  | 'host.container_down'
  | 'host.duplicate_process'
  | 'host.heartbeat_stale'
  | 'host.candle_divergence'
  | 'host.divergence_unchecked'
  | 'other'

const KNOWN = new Set<EventType>([
  'trade.opened', 'trade.closed', 'bot.error', 'bot.warning', 'summary.daily',
  'watchdog.price_stall', 'watchdog.calendar_alert', 'watchdog.calendar_info', 'watchdog.dropped_alert', 'watchdog.test',
  'host.container_down', 'host.duplicate_process', 'host.heartbeat_stale', 'host.candle_divergence', 'host.divergence_unchecked',
  'day.skip', 'pusher.online', 'pusher.stale', 'pusher.recovered',
])

/** Short headings for alert types whose text comes straight from Telegram. */
export const TYPE_HEADING: Partial<Record<EventType, string>> = {
  'bot.error': 'Bot error',
  'bot.warning': 'Bot warning',
  'watchdog.price_stall': 'Price feed stalled',
  'watchdog.dropped_alert': 'Alert never delivered',
  'watchdog.calendar_alert': 'Calendar going stale',
  'watchdog.calendar_info': 'Calendar notice',
  'host.container_down': 'Bot container down',
  'host.duplicate_process': 'Duplicate bot process',
  'host.heartbeat_stale': 'Heartbeat stale',
  'host.candle_divergence': 'Candle source divergence',
  'host.divergence_unchecked': 'Divergence unchecked',
  'pusher.online': 'Status pusher online',
  'pusher.stale': 'Server silent',
  'pusher.recovered': 'Server back to normal',
}

export function eventType(a: BotAlert): EventType {
  if (a.type && KNOWN.has(a.type as EventType)) return a.type as EventType
  if (a.type?.endsWith('.error')) return 'bot.error'
  if (/^TEST\b/i.test(a.title)) return 'watchdog.test'
  switch (a.kind) {
    case 'trade_open':
      return 'trade.opened'
    case 'trade_close':
      return 'trade.closed'
    case 'error':
      return 'bot.error'
    case 'daily_summary':
      return 'summary.daily'
    case 'watchdog':
      return /stall|tick/i.test(a.title) ? 'watchdog.price_stall' : /calendar|bls|fed/i.test(a.title) ? (a.severity === 'info' ? 'watchdog.calendar_info' : 'watchdog.calendar_alert') : /dropped/i.test(a.title) ? 'watchdog.dropped_alert' : 'other'
    default:
      return 'other'
  }
}

export type Sender = 'bot' | 'daily_summary' | 'feed_watchdog' | 'host_watchdog' | 'pusher'
export function senderOf(a: BotAlert): Sender {
  if (a.source) return a.source as Sender
  const t = eventType(a)
  if (t === 'summary.daily') return 'daily_summary'
  if (t.startsWith('watchdog.')) return 'feed_watchdog'
  if (t.startsWith('host.')) return 'host_watchdog'
  if (t === 'pusher.online' || t === 'day.skip') return 'pusher'
  return 'bot'
}

/** Watchdog test sends (and any other *.test): shown in the feed as muted "Test" cards, never pushed,
 *  never a problem (trading-system chat, 2026-12-19). */
export const isTest = (a: BotAlert) => eventType(a) === 'watchdog.test' || (a.type ?? '').endsWith('.test')

/** "Watchdog cleared: stall:GBPUSD" / "✅ WATCHDOG cleared: …" — a recovery notice, not a problem. */
export const isCleared = (a: BotAlert) => a.type === 'pusher.recovered' || /\bcleared\b/i.test(a.title) || /^✅/.test(a.telegram_text ?? '')

/** The watchdog condition key ("stall:GBPUSD", "calendar:bls"), from fields.key or the title. */
export function conditionKey(a: BotAlert): string | null {
  const k = fstr(a, 'key')
  if (k) return k
  const m = a.title.match(/\b((?:stall|calendar|calinfo|log|cronlog|host):[A-Za-z0-9_.-]+)/)
  return m ? m[1] : null
}

/** id → when it was cleared, for alerts followed by a matching "cleared" notice. */
export function clearedAt(alerts: BotAlert[]): Map<number, string> {
  const out = new Map<number, string>()
  const byTime = [...alerts].sort((x, y) => (x.sent_at < y.sent_at ? -1 : 1))
  const open = new Map<string, BotAlert[]>()
  for (const a of byTime) {
    const k = conditionKey(a)
    if (!k) continue
    if (isCleared(a)) {
      for (const o of open.get(k) ?? []) out.set(o.id, a.sent_at)
      open.delete(k)
    } else open.set(k, [...(open.get(k) ?? []), a])
  }
  return out
}

/**
 * A "no prices" alert sent while FX is shut for a holiday: expected, not a fault. Deliberately
 * narrow — other heartbeats, other mismatches and server alerts still count. Same rule as
 * private.is_holiday_noise() in the database, which skips the phone notification.
 */
export function isHolidayNoise(a: BotAlert): boolean {
  if (!fxHoliday(Date.parse(a.sent_at))) return false
  const text = `${a.title} ${a.body ?? ''}`
  if (a.type === 'watchdog.price_stall') return true
  if (a.type === 'host.heartbeat_stale') return /candle_stream/i.test(text)
  if (a.type === 'bot.error') return /NOT on the price stream/i.test(text) || /instrument MISMATCH: marketStatus '[A-Z_]+' != 'TRADEABLE'\s*$/i.test(text)
  return false
}

/** For Home's "needs you": red (high/crit) alerts that haven't been cleared since. */
export const needsAttention = (a: BotAlert, cleared: Map<number, string>) => !isTest(a) && !isCleared(a) && !isHolidayNoise(a) && a.severity === 'crit' && !cleared.has(a.id)

export const isProblem = (a: BotAlert) => {
  if (isCleared(a) || isTest(a) || isHolidayNoise(a)) return false
  const t = eventType(a)
  return a.severity !== 'info' || t === 'bot.error' || t === 'watchdog.price_stall' || t === 'watchdog.dropped_alert' || t === 'watchdog.calendar_alert' || t === 'host.container_down' || t === 'host.duplicate_process' || t === 'host.heartbeat_stale'
}

// Typed reads from `fields`, tolerant of missing values.
export const fnum = (a: BotAlert, k: string): number | null => {
  const v = a.fields?.[k]
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
export const fstr = (a: BotAlert, k: string): string | null => {
  const v = a.fields?.[k]
  return typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : null
}

/** BUY/SELL from fields, else from the title ("USDJPY BUY 1.70 opened", "CLOSED LONG …"). */
export function sideOf(a: BotAlert): 'BUY' | 'SELL' | null {
  const s = (fstr(a, 'side') ?? a.title).toUpperCase()
  if (/\b(BUY|LONG)\b/.test(s)) return 'BUY'
  if (/\b(SELL|SHORT)\b/.test(s)) return 'SELL'
  return null
}

/** R from fields, else the first "+1.42R" in title/body. */
export function rOf(a: BotAlert): number | null {
  const r = fnum(a, 'r')
  if (r != null) return r
  const m = `${a.title} ${a.body ?? ''}`.match(/([+-−]?\d+(?:\.\d+)?)\s*R\b/)
  return m ? Number(m[1].replace('−', '-')) : null
}

/** UTC instant of the latest 23:00Z daily-summary slot that is at least `graceMin` old. */
export function lastSummaryDue(now: number, graceMin = 15): number {
  const d = new Date(now)
  const slot = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 0, 0)
  return now >= slot + graceMin * 60_000 ? slot : slot - 86_400_000
}

export type SenderHealth = { sender: Sender; label: string; last: string | null; level: 'ok' | 'warn' | 'crit' | 'idle'; note: string }

/**
 * "Last heard from each sender" (handover §4). Silence rules:
 * - Pusher: the status snapshot age (2-min cadence): 10 min amber, 30 min red.
 * - Bot: newest tick in the snapshot; >5 min amber, >15 min red. Only judged while a snapshot is fresh.
 * - Daily summary: must have arrived after the last 23:00Z slot (+15 min grace), else red.
 * - Watchdog: only messages on problems, so judge its last run from the snapshot; >35 min amber, >60 red.
 */
export function senderHealth(alerts: BotAlert[], status: { captured_at: string; payload: StatusPayload } | null, now: number): SenderHealth[] {
  const lastBy = (s: Sender) => alerts.filter((a) => senderOf(a) === s).reduce<string | null>((m, a) => (!m || a.sent_at > m ? a.sent_at : m), null)
  const mins = (iso: string | null | undefined) => (iso ? (now - Date.parse(iso)) / 60000 : Infinity)
  const h = status?.payload.health ?? {}
  const snapAge = mins(status?.captured_at)
  const fresh = snapAge < 10

  const pusher: SenderHealth = { sender: 'pusher', label: 'Status pusher', last: status?.captured_at ?? null, level: !status ? 'idle' : snapAge >= 30 ? 'crit' : snapAge >= 10 ? 'warn' : 'ok', note: !status ? 'Not set up yet' : 'Every 2 min' }

  // last_tick_at is the start of the newest 15-min TICKS slot, so judge it with tickHealth.
  const tk = status ? tickHealth(status.payload, now) : { level: 'idle' as const, text: '' }
  const bot: SenderHealth = {
    sender: 'bot',
    label: 'Bot',
    // Healthy ticks: the bot was seen alive in the newest snapshot. Otherwise show when the newest tick slot began.
    last: tk.level === 'ok' && status ? status.captured_at : h.last_tick_at ?? lastBy('bot'),
    level: !status || !fresh ? 'idle' : tk.level,
    note: tk.level === 'idle' && tk.text ? tk.text : h.ticks_last_15m != null ? `${h.ticks_last_15m.toLocaleString()} ticks in the last 15-min slot` : 'Trades and errors',
  }

  const lastDaily = lastBy('daily_summary')
  const due = lastSummaryDue(now)
  const daily: SenderHealth = {
    sender: 'daily_summary',
    label: 'Daily summary',
    last: lastDaily,
    level: !status && !lastDaily ? 'idle' : lastDaily && Date.parse(lastDaily) >= due ? 'ok' : 'crit',
    note:
      (!status && !lastDaily) || (lastDaily && Date.parse(lastDaily) >= due)
        ? 'Every day 07:00 KL'
        : `Missed the ${new Date(due).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' })} 07:00 KL run`,
  }

  const wdRun = h.watchdog_last_run_at ?? null
  const wdAge = mins(wdRun)
  const watchdog: SenderHealth = {
    sender: 'feed_watchdog',
    label: 'Feed watchdog',
    last: wdRun ?? lastBy('feed_watchdog'),
    // It only runs while FX is open, so a weekend gap is expected, not a problem.
    level: !wdRun ? 'idle' : fxClosed(now) && wdAge > 35 ? 'idle' : wdAge > 60 ? 'crit' : wdAge > 35 ? 'warn' : 'ok',
    note: fxClosed(now) && wdAge > 35 ? 'Paused while FX is closed' : wdRun ? 'Checks every 15 min · speaks on problems' : 'Speaks only on problems',
  }
  return [bot, daily, watchdog, pusher]
}

/** Day steps for the stepper. Skip codes and faults end the day early. */
export const DAY_STEPS = ['COLLECTING', 'ARMED', 'IN POSITION', 'EXITING', 'CLOSED'] as const
export function dayStep(state?: string): { index: number; end: 'normal' | 'skip' | 'fault' | null; code: string } {
  const s = (state ?? '').replaceAll('_', ' ').toUpperCase().trim()
  const i = DAY_STEPS.indexOf(s as (typeof DAY_STEPS)[number])
  if (i >= 0) return { index: i, end: i === 4 ? 'normal' : null, code: s }
  if (s === 'REJECTED' || s === 'FILL UNKNOWN' || s.includes('STUCK')) return { index: 2, end: 'fault', code: s }
  // Normal: the bot is confirming an order with IG before it knows the position.
  if (s === 'RESOLVING') return { index: 2, end: null, code: s }
  if (s.startsWith('SKIP') || s.startsWith('MISSED') || s === 'IG HOLIDAY') return { index: 0, end: 'skip', code: s }
  return { index: -1, end: null, code: s || 'UNKNOWN' }
}

export const SKIP_TEXT: Record<string, string> = {
  'SKIP NEWS': 'Skipped for big US news (NFP, CPI or FOMC)',
  'SKIP INCOMPLETE': 'Skipped: the Asian range had gaps',
  'MISSED STREAM GAP': 'Missed: the price stream dropped at the wrong time',
  'IG HOLIDAY': 'IG holiday',
}

/** "v2" / "v3" from fields.strategy, or null. Same rule as the phone notification title (bot-push). */
export const strategyTag = (a: BotAlert): string | null => {
  const s = a.fields?.strategy
  return typeof s === 'string' && /^v\d+$/.test(s) ? s : null
}

/** A skip-day line, with new codes in words. `labelled` drops the leading "v3 " when a label shows it. */
export function skipText(a: BotAlert, labelled: boolean): string {
  let t = a.title.replaceAll('IG_HOLIDAY', 'IG holiday')
  if (fstr(a, 'code') === 'IG_HOLIDAY' && !t.includes('IG holiday')) t += ': IG holiday'
  return labelled ? t.replace(/^v\d+\s+/, '') : t
}

/**
 * The real daily summary (scripts/daily_summary.py): line 1 is "all clear" or "CHECK: …", line 2 the
 * title, then sections, then a "v2 Asian" block. Pull out the lines worth showing on the card.
 */
export function parseDailySummary(text: string | null | undefined) {
  const lines = (text ?? '').split('\n').map((l) => l.trim())
  const first = lines[0] ?? ''
  const check = /^CHECK:/i.test(first) ? first.replace(/^CHECK:\s*/i, '') : null
  const clear = /^all clear$/i.test(first)
  const find = (re: RegExp) => lines.find((l) => re.test(l)) ?? null
  return {
    clear,
    check,
    fxDay: find(/^FX day \d{4}-\d{2}-\d{2}:/),
    v2: find(/^v3 trades \d+/) ?? find(/^v2 trades \d+\/\d+/),
    faults: find(/^execution faults \d+/),
    trades: find(/^Trades: /),
  }
}

/** Telegram texts start with level emoji ("🔴 ", "🟢 ⚪ ", "⚠️ WATCHDOG ALERT: "); the card already says that. */
export const cleanText = (t: string) => t.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').replace(/^WATCHDOG (ALERT|info|cleared):\s*/i, '').trim()

/**
 * The line to show on a card. The pusher sends a short label as title ("Spread ceiling",
 * "Watchdog: stall:GBPUSD") and the real text in body; older or simpler senders put it all in title.
 */
export function alertText(a: BotAlert): string {
  const label = a.title.length <= 48 && !/[.;—–]|\s--\s/.test(a.title)
  if (a.body && label) return cleanText(a.body)
  return cleanText(a.title)
}

/** "stall:GBPUSD" → "GBPUSD"; used to say what recovered. */
export const conditionSubject = (a: BotAlert) => conditionKey(a)?.split(':').slice(1).join(':') ?? null
