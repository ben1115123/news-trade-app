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
}

export type BotStatusRow = { id: number; captured_at: string; received_at: string; payload: StatusPayload }

export type BotAlert = {
  id: number
  sent_at: string
  kind: 'trade_open' | 'trade_close' | 'error' | 'daily_summary' | 'watchdog' | 'info'
  severity: 'info' | 'warn' | 'crit'
  title: string
  body: string | null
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

export type NbaSide = {
  abbr: string
  name: string
  logo: string | null
  score: number | null
  record: string | null
  winner: boolean
  top_scorer: { name: string; pts: number } | null
}
export type NbaGame = {
  id: string
  date: string
  state: 'pre' | 'in' | 'post'
  detail: string
  headline: string | null
  broadcast: string | null
  home: NbaSide
  away: NbaSide
}
export type Scoreboard = {
  yesterday: { date: string; games: NbaGame[] }
  today: { date: string; games: NbaGame[] }
}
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
