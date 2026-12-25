// Shape of the status snapshot the VPS pushes (schema 1). Every field is optional so the
// page degrades gracefully while the server side is being built. Keep in sync with
// docs/STATUS_PAYLOAD.md.
export type StatusPayload = {
  schema?: number
  generated_at?: string
  v2?: {
    trades?: number
    target?: number
    phase?: string
    cum_r?: number
    mean_r?: number
    median_cost_ratio?: number
    cost_kill?: number
    faults?: number
    skips?: Record<string, number>
  }
  today?: {
    fx_day?: string
    state?: string
    range_high?: number | null
    range_low?: number | null
    side?: string | null
    entry?: number | null
    stop?: number | null
    target?: number | null
    open_r?: number | null
    next_event?: { label?: string; at?: string } | null
    note?: string | null
  }
  last_trades?: {
    fx_day?: string
    side?: string
    entry?: number
    exit?: number
    r?: number
    cost_ratio?: number
    exit_reason?: string
  }[]
  health?: {
    bot_started_at?: string
    restart_count?: number
    last_tick_at?: string
    ticks_last_15m?: number
    stream_drops_today?: number
    ig_session_errors_today?: number
    pricefeed_last_candle_at?: string
    watchdog_last_run_at?: string
  }
  calendar?: {
    ok?: boolean
    next_event?: { name?: string; at?: string } | null
    note?: string | null
  }
  paper?: { strategies?: number; signals_today?: number }
  /**
   * Schema 2 (optional): one entry per strategy. When present it wins over the top-level
   * v2 / today / last_trades, which are read as a single strategy for schema 1.
   */
  strategies?: StrategyStatus[]
}

export type StrategyStatus = {
  id: string
  name?: string
  instrument?: string
  mode?: 'live' | 'demo' | 'paper'
  phase?: string
  trades?: number
  target?: number
  cum_r?: number
  mean_r?: number
  median_cost_ratio?: number
  cost_kill?: number
  /** Total execution faults since the v2 start (the Phase 1 kill number, resolved or not). */
  faults?: number
  /** The subset of `faults` not yet resolved. */
  faults_unresolved?: number
  skips?: Record<string, number>
  today?: NonNullable<StatusPayload['today']>
  last_trades?: NonNullable<StatusPayload['last_trades']>
  // From v3 on (trading-system chat, 2026-12-25). v2 gets status "finished" and finished_at.
  status?: string
  started_at?: string
  finished_at?: string
  /** Trade counts at which results are reviewed; `target` is the next one. */
  checkpoints?: number[]
  r_stop?: number
  r_stop_hit?: boolean
  /** Incidents in the last 30 trades; incidents_amber says when that is too many. */
  incidents?: number
  incidents_amber?: boolean
  incidents_total?: number
  other_refusals?: number
}

export type BotStatusRow = { id: number; captured_at: string; received_at: string; payload: StatusPayload }

export type BotAlert = {
  id: number
  sent_at: string
  kind: 'trade_open' | 'trade_close' | 'error' | 'daily_summary' | 'watchdog' | 'info'
  severity: 'info' | 'warn' | 'crit'
  title: string
  body: string | null
  /** Handover shape (2026-12-17): trade.opened, trade.closed, bot.error, summary.daily, watchdog.*, day.skip … */
  type?: string | null
  /** bot | daily_summary | feed_watchdog | host_watchdog | pusher (any lowercase name is accepted) */
  source?: string | null
  fields?: Record<string, unknown> | null
  telegram_text?: string | null
}

export type NewsItem = {
  id: number
  category: 'cyber' | 'nba'
  source: string
  title: string
  url: string
  summary: string | null
  image_url: string | null
  tags: string[]
  published_at: string
  also_sources?: string[]
  also_urls?: string[]
}

export type NbaLeader = { name: string; value: number; headshot: string | null } | null
export type NbaSide = {
  abbr: string
  name: string
  logo: string | null
  color?: string | null
  score: number | null
  record: string | null
  winner: boolean
  linescores?: number[]
  top_scorer: { name: string; pts: number } | null
  leaders?: { pts: NbaLeader; reb: NbaLeader; ast: NbaLeader }
}
export type NbaGame = {
  id: string
  date: string
  state: 'pre' | 'in' | 'post'
  detail: string
  period?: number
  clock?: string | null
  headline: string | null
  broadcast: string | null
  home: NbaSide
  away: NbaSide
}
export type Scoreboard = {
  yesterday: { date: string; games: NbaGame[] }
  today: { date: string; games: NbaGame[] }
  tomorrow?: { date: string; games: NbaGame[] }
}
export type Injury = {
  id: string
  team: string
  team_name: string
  player: string
  short: string
  pos: string | null
  headshot: string | null
  status: string
  injury: string | null
  detail: string | null
  return_date: string | null
  updated: string | null
  note: string | null
}
export type Injuries = { players: Injury[]; source_updated: string | null }
export type FeedHealth = { source: string; category: 'cyber' | 'nba'; last_run: string; last_ok: string | null; fail_streak: number; last_error: string | null }
export type StandingTeam = {
  abbr: string
  name: string
  logo: string | null
  wins: number
  losses: number
  pct: string
  gb: string
  streak: string
  last10: string
  seed: number | null
}
export type Standings = { conferences: { name: string; teams: StandingTeam[] }[] }
