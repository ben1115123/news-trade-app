import type { BotAlert, BotStatusRow } from '../types'

/**
 * Made-up data for #/bot/demo: every message type in the Telegram catalog, three strategies.
 * Nothing here is real; the page says so. Times are relative to now so it always looks current.
 */
export function demoData(now = Date.now()): { status: BotStatusRow; alerts: BotAlert[] } {
  const iso = (msAgo: number) => new Date(now - msAgo).toISOString()
  const min = 60_000
  const hr = 60 * min
  const klDay = new Date(now + 8 * hr).toISOString().slice(0, 10)
  const v2Today = {
    fx_day: klDay,
    state: 'IN POSITION',
    range_high: 154.412,
    range_low: 153.98,
    side: 'BUY',
    entry: 154.43,
    stop: 153.98,
    target: null,
    open_r: 0.64,
    next_event: { label: 'Time exit', at: new Date(now + 3 * hr + 20 * min).toISOString() },
    note: null,
  }
  const status: BotStatusRow = {
    id: 0,
    captured_at: iso(50_000),
    received_at: iso(50_000),
    payload: {
      schema: 2,
      generated_at: iso(50_000),
      strategies: [
        {
          id: 'v2', name: 'USDJPY v2', instrument: 'USDJPY', mode: 'demo', phase: 'Phase 1',
          trades: 13, target: 30, cum_r: 7.86, mean_r: 0.6, median_cost_ratio: 0.92, cost_kill: 2, faults: 0,
          skips: { SKIP_NEWS: 3, SKIP_INCOMPLETE: 1 }, today: v2Today,
          last_trades: [
            { fx_day: offsetDay(klDay, -1), side: 'LONG', entry: 154.102, exit: 154.39, r: 1.42, cost_ratio: 0.88, exit_reason: 'TIME' },
            { fx_day: offsetDay(klDay, -2), side: 'SHORT', entry: 154.5, exit: 154.72, r: -1.0, cost_ratio: 0.95, exit_reason: 'STOP' },
            { fx_day: offsetDay(klDay, -4), side: 'LONG', entry: 153.71, exit: 154.12, r: 2.05, cost_ratio: 0.81, exit_reason: 'TIME' },
          ],
        },
        {
          id: 'gold_orb', name: 'Gold ORB', instrument: 'XAUUSD', mode: 'paper', phase: 'Paper',
          trades: 4, target: 30, cum_r: -0.8, mean_r: -0.2, median_cost_ratio: 1.12, cost_kill: 2, faults: 0, skips: {},
          today: { fx_day: klDay, state: 'ARMED', range_high: 2662.4, range_low: 2648.9, next_event: { label: 'Range closes', at: new Date(now + 55 * min).toISOString() } },
          last_trades: [{ fx_day: offsetDay(klDay, -1), side: 'SHORT', entry: 2651.2, exit: 2659, r: -1, cost_ratio: 1.1, exit_reason: 'STOP' }],
        },
        {
          id: 'eur_v1', name: 'EURUSD v1', instrument: 'EURUSD', mode: 'demo', phase: 'Phase 1',
          trades: 9, target: 30, cum_r: 2.1, mean_r: 0.23, median_cost_ratio: 0.7, cost_kill: 2, faults: 0, skips: { SKIP_NEWS: 1 },
          today: { fx_day: klDay, state: 'SKIP_NEWS' },
          last_trades: [],
        },
      ],
      health: {
        bot_started_at: '2026-11-16T16:14:26Z', restart_count: 0, last_tick_at: iso(20_000), ticks_last_15m: 412,
        stream_drops_today: 1, ig_session_errors_today: 0, pricefeed_last_candle_at: iso(min), watchdog_last_run_at: iso(7 * min),
      },
      calendar: { ok: true, next_event: { name: 'US CPI', at: new Date(now + 5 * 24 * hr).toISOString() }, note: 'BLS needs a manual re-read before 2027-03-02' },
      paper: { strategies: 13, signals_today: 2 },
    },
  }

  const summary = [
    `📊 Daily summary — ${klDay}`,
    'v2: 13/30 trades · cum +7.86R · median cost 0.92 (kill 2.0) · faults 0',
    'Yesterday: LONG +1.42R (time exit)',
    'Trigger: range high 154.412 / bid 154.430',
    'Bot alive · restarts 0',
    '✅ All clear (0 ERROR lines in 24h)',
  ].join('\n')
  const summaryIssues = [
    '📊 Daily summary',
    'v2: 12/30 trades · cum +6.44R · median cost 0.94 · faults 0',
    'Yesterday: SKIP_NEWS (US CPI)',
    'Bot alive · restarts 0',
    '⚠️ 3 ERROR lines in the last 24h (IG session re-login)',
  ].join('\n')

  let id = 1
  const a = (msAgo: number, x: Partial<BotAlert>): BotAlert => ({
    id: id++, sent_at: iso(msAgo), kind: 'info', severity: 'info', title: '', body: null, type: null, source: null, fields: null, telegram_text: null, ...x,
  })
  const alerts: BotAlert[] = [
    a(12 * min, { kind: 'trade_open', type: 'trade.opened', source: 'bot', title: 'USDJPY BUY 1.70 opened', fields: { strategy: 'v2', side: 'BUY', size: 1.7, level: 154.43, stop: 153.98, trade_id: 1079 }, telegram_text: '🟢 OPENED USDJPY Mini BUY 1.70 @ 154.430 · stop 153.980' }),
    a(40 * min, { kind: 'watchdog', type: 'watchdog.calendar_info', source: 'feed_watchdog', title: 'RBA calendar is 6 days from stale (no effect on v2)' }),
    a(4 * hr + 13 * min, { kind: 'daily_summary', type: 'summary.daily', source: 'daily_summary', title: '13/30 · +7.86R · cost 0.92 · 0 faults · yesterday LONG +1.42R · all clear', body: summary, telegram_text: summary }),
    a(5 * hr, { kind: 'trade_open', type: 'trade.opened', source: 'bot', title: 'XAUUSD SELL 0.50 opened (paper)', fields: { strategy: 'gold_orb', side: 'SELL', size: 0.5, level: 2651.2, stop: 2659 } }),
    a(4 * hr + 30 * min, { kind: 'trade_close', type: 'trade.closed', source: 'bot', title: 'CLOSED XAUUSD SELL −1.00R (STOP)', fields: { strategy: 'gold_orb', side: 'SELL', r: -1, level: 2659, reason: 'STOP' } }),
    a(12 * hr, { kind: 'trade_close', type: 'trade.closed', source: 'bot', title: 'CLOSED LONG USDJPY +1.42R (TIME)', fields: { strategy: 'v2', side: 'BUY', r: 1.42, level: 154.39, pnl: 312.4, reason: 'TIME', trade_id: 1078 }, telegram_text: '✅ CLOSED USDJPY Mini BUY 1.70 @ 154.390\nP&L +312.40 · TIME exit' }),
    a(19 * hr, { kind: 'trade_open', type: 'trade.opened', source: 'bot', title: 'USDJPY BUY 1.70 opened', fields: { strategy: 'v2', side: 'BUY', size: 1.7, level: 154.102, stop: 153.9, trade_id: 1078 }, telegram_text: '🟢 OPENED USDJPY Mini BUY 1.70 @ 154.102 · stop 153.900' }),
    a(30 * hr, { kind: 'watchdog', type: 'watchdog.price_stall', source: 'feed_watchdog', severity: 'crit', title: 'USDJPY: 0 ticks in 2 consecutive 15-min slots', body: 'Since 14:30 KL. IG stream looks silent; the bot keeps retrying.' }),
    a(31 * hr, { kind: 'watchdog', type: 'watchdog.dropped_alert', source: 'feed_watchdog', severity: 'warn', title: 'Macro calendar refresh alert was logged but never reached Telegram', body: 'From: in-container cron (no Telegram env).' }),
    a(36 * hr, { kind: 'trade_close', type: 'trade.closed', source: 'bot', title: 'CLOSED SHORT USDJPY −1.00R (STOP)', fields: { strategy: 'v2', side: 'SELL', r: -1, level: 154.72, pnl: -219.8, reason: 'STOP', trade_id: 1077 }, telegram_text: '🔴 CLOSED USDJPY Mini SELL 1.70 @ 154.720\nP&L −219.80 · STOP hit' }),
    a(44 * hr, { kind: 'error', type: 'bot.error', source: 'bot', severity: 'crit', title: 'Fill not confirmed within 15 min (FILL_UNKNOWN)', body: 'Order sent 12:04 KL; no matching deal in IG history yet. Reconcile will retry. This counts as an execution fault if it does not resolve.', fields: { strategy: 'v2' } }),
    a(44 * hr - 9 * min, { kind: 'info', type: 'bot.resolved', source: 'bot', title: 'Resolved: fill confirmed at 154.512 after 11 min (no fault)', fields: { strategy: 'v2' } }),
    a(52 * hr, { kind: 'info', type: 'day.skip', source: 'pusher', title: 'No trade — SKIP_NEWS (US CPI)', fields: { strategy: 'v2', code: 'SKIP_NEWS' } }),
    a(52 * hr + 4 * min, { kind: 'info', type: 'day.skip', source: 'pusher', title: 'No trade — SKIP_NEWS (US CPI)', fields: { strategy: 'eur_v1', code: 'SKIP_NEWS' } }),
    a(52 * hr + 13 * min, { kind: 'daily_summary', type: 'summary.daily', source: 'daily_summary', severity: 'warn', title: '12/30 · +6.44R · cost 0.94 · 3 ERROR lines (IG session re-login)', body: summaryIssues, telegram_text: summaryIssues }),
    a(60 * hr, { kind: 'watchdog', type: 'watchdog.calendar_alert', source: 'feed_watchdog', severity: 'warn', title: 'BLS calendar goes stale in 6 days (2027-03-02): re-read needed' }),
    a(61 * hr, { kind: 'watchdog', type: 'watchdog.test', source: 'feed_watchdog', title: 'TEST — watchdog wiring' }),
  ]
  alerts.sort((x, y) => (x.sent_at < y.sent_at ? 1 : -1))
  return { status, alerts }
}

function offsetDay(d: string, n: number) {
  const t = new Date(d + 'T12:00:00Z')
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
