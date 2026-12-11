# Handover to the trading-system chat: status pusher for the phone app

From the "news and trade app" chat, 2026-12-11. **This is a one-time setup on the VPS.** After it's done the app runs without anyone needing to SSH.

## 1. What changed (ruling, approved by Ben 2026-12-11)

The original handover (§3 red line 2, §4) said no status data off the server and suggested Tailscale. **Ben approved an exception:** the bot's status snapshot and alert messages are pushed **outbound** to Supabase, where only his logged-in account can read them (row-level security plus an email allowlist). The app is hosted on Vercel.

What stays the same:
- **No inbound exposure.** No new ports, no Tailscale, no Funnel. The VPS only makes outbound HTTPS calls to `pusrdsluaexhodkziwie.supabase.co`.
- **Every other red line stands:** the bot is not touched, DB reads use `mode=ro` and stay short, no IG API calls, no IG credentials in the pusher, the deploy window, the gates, coordination with dashboard #6, and Telegram keeps running in parallel.
- **No account identifiers** (IG account IDs, API keys, hostnames beyond what's needed) go in the payload. Keep alert bodies to the same text Telegram gets.

Please record this ruling in `docs/OPERATIONS_LOG.md`.

## 2. What to build

A host-side **status pusher** that sits alongside the dashboard #6 watchdog. It can be a host cron job or its own small container, whichever fits #6 best. It must:

1. **Run every 2 minutes.** Build a status snapshot (schema in §4) from short `mode=ro` reads, `docker inspect bot`, and log summaries. **No IG calls.**
2. **Send alerts.** Send the same events Telegram gets as `p_alerts`:
   - trade OPENED / CLOSED (derive these from trades-table changes since the last run, tracked in a small state file),
   - ERROR alerts,
   - the 07:00 KL daily summary text,
   - the #6 watchdog alerts (price stall, calendar staleness, dropped-alert detection).
   The simplest way is for the watchdog to add the app as a second sink next to Telegram. Alerts that Telegram silently drops (the in-container cron gap) **should** still reach the app if the host can see them.
3. **Call one endpoint**, with a timeout of 10 s or less, and never retry in a tight loop. If a call fails, log it and skip until the next run.

```
POST https://pusrdsluaexhodkziwie.supabase.co/rest/v1/rpc/ingest_status
apikey: sb_publishable_fuJzCeZ7eOZLl8TZ91ayLg_tccttpVR          # public key, fine to commit
Content-Type: application/json

{ "p_token": "<INGEST_TOKEN from the env file>",
  "p_status": { ...snapshot, see §4... },            # or null
  "p_alerts": [ { "sent_at": "...Z", "kind": "trade_close", "severity": "info",
                  "title": "CLOSED LONG USDJPY +1.42R", "body": "...",
                  "dedupe_key": "trade_close:123" } ] }  # max 50 per call
```

The token can **only append** status rows and alerts. It cannot read, change or delete anything. A wrong token returns HTTP 401 or 403. `dedupe_key` makes re-sends harmless; use these:
`trade_open:<trade_id>`, `trade_close:<trade_id>`, `daily:<fx_day>`, `watchdog:<check>:<YYYY-MM-DDTHH:MM rounded to the check interval>`, `error:<sha1(line)>`.

`kind` must be one of: `trade_open`, `trade_close`, `error`, `daily_summary`, `watchdog`, `info`. `severity` must be one of: `info`, `warn`, `crit`.

## 3. Secret setup (Ben types this on the server; nothing pasted in chat)

```bash
sudo install -d -m 700 -o ubuntu -g ubuntu /etc/status-pusher
umask 077
printf 'INGEST_TOKEN=%s\n' "$(openssl rand -hex 32)" > /etc/status-pusher/env
chmod 600 /etc/status-pusher/env
# Print ONLY the SHA-256 hash of the token (safe to share; the token itself is never shown):
( . /etc/status-pusher/env; printf %s "$INGEST_TOKEN" | sha256sum | cut -d' ' -f1 )
```

Ben pastes **only the hash** into the "news and trade app" chat. That chat registers it with:
`insert into private.ingest_tokens (token_sha256, label) values ('<hash>', 'vps-2026-12');`

To revoke: delete that row. A new token means a new row.

## 4. Status snapshot schema (v1)

Every field is optional, and the app shows `—` for anything missing. Times are ISO-8601 UTC with `Z`. Keep the payload under 64 KB.

```json
{
  "schema": 1,
  "generated_at": "2026-12-11T04:30:00Z",
  "v2": {
    "trades": 12, "target": 30, "phase": "Phase 1",
    "cum_r": 6.44, "mean_r": 0.54,
    "median_cost_ratio": 0.92, "cost_kill": 2.0,
    "faults": 0,
    "skips": { "SKIP_NEWS": 3, "SKIP_INCOMPLETE": 1, "MISSED_STREAM_GAP": 0 }
  },
  "today": {
    "fx_day": "2026-12-11", "state": "ARMED",
    "range_high": 155.412, "range_low": 154.980,
    "side": null, "entry": null, "stop": null, "target": null, "open_r": null,
    "next_event": { "label": "Time exit", "at": "2026-12-11T16:00:00Z" },
    "note": null
  },
  "last_trades": [
    { "fx_day": "2026-12-10", "side": "LONG", "entry": 155.1, "exit": 155.88,
      "r": 1.42, "cost_ratio": 0.88, "exit_reason": "target" }
  ],
  "health": {
    "bot_started_at": "2026-11-16T16:14:26.95Z", "restart_count": 0,
    "last_tick_at": "...", "ticks_last_15m": 412,
    "stream_drops_today": 1, "ig_session_errors_today": 0,
    "pricefeed_last_candle_at": "...", "watchdog_last_run_at": "..."
  },
  "calendar": { "ok": true, "next_event": { "name": "US CPI", "at": "..." },
                "note": "BLS needs a manual re-read before 2027-03-02" },
  "paper": { "strategies": 13, "signals_today": 2 }
}
```

- `v2.faults` must use the 2026-12-10 ruling: `asian_demo_blocks` rows **plus** REJECTED, FILL_UNKNOWN, and ORDERING/EXITING stuck for more than 15 min. Use the same function #6 uses for the dashboard and summary, so the three never disagree.
- `today.state` is one of COLLECTING, ARMED, IN POSITION, EXITING, CLOSED, a skip code, REJECTED or FILL_UNKNOWN. The app colours REJECTED and FILL_UNKNOWN red.
- `last_trades`: the newest 5, newest first.
- The heavy parts (cumulative R, medians, skip counts) can be computed on a **copy** of the DB, per red line 3, or cached and refreshed less often.

## 5. How the app reacts

- When the newest snapshot is 10 min old the app shows **Stale (amber)**. At 30 min it shows **Stale (red)**. So if the pusher, the cron or the VPS dies, Ben sees it in the app as well as through Telegram.
- Retention: 14 days of snapshots and 180 days of alerts, pruned in Supabase.

## 6. Deploy checklist (your normal process)

- [ ] Build on its own branch after dashboard #6 has merged, or together with it, since both touch the host cron file and compose.
- [ ] Gates: full test suite, ruff with 0 new findings, protected paths have empty diffs, bot and nginx compose blocks byte-identical.
- [ ] Rollback plan written first. Rollback means removing the cron entry or container. Supabase needs nothing undone, and the token hash can stay or be deleted.
- [ ] Deploy only in the window: weekdays 00:20–05:30 KL (16:20–21:30Z), never 06:00–07:00 KL, or at the weekend while the market is closed.
- [ ] Afterwards: bot StartedAt and RestartCount are unchanged. Send one test call with only `p_alerts: [{kind: "info", title: "Status pusher online", dedupe_key: "info:pusher-online:<date>"}]`, then check that the app shows it and that "Live" turns green.
- [ ] Log the deploy in `docs/OPERATIONS_LOG.md`.

## 7. Later (Phase B, not now)

Web Push notifications from the app itself. This will be a Supabase function triggered by new `bot_alerts` rows, so the VPS doesn't need to change again. Telegram stays on until the app has proven reliable over several weeks.
