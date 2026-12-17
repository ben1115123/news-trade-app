# Prompt for the trading-repo Claude Code agent: status pusher for the Pulse app

Paste everything below the line into Claude Code, opened in the trading repo on the laptop (with its usual SSH access to the VPS). It works in phases and **stops at every gate** until Ben replies.

---

You are building a **host-side status pusher** for Ben's phone app ("Pulse"). It runs on the VPS next to the bot. Every 2 minutes it sends a status snapshot plus the same events Telegram gets to the app's Supabase endpoint. Telegram stays on, unchanged, in parallel. Work in the phases below and **STOP where it says STOP**. Don't continue until Ben replies with the word shown.

## Red lines (these override everything below)

1. **The bot is frozen** (image 667f6579, code 9c30935) for the v2 measurement. Don't edit, rebuild, restart or exec into the `bot` container. No "just add a line" inside it.
2. **No IG API calls** and no IG credentials anywhere in the pusher.
3. **DB reads are read-only and short:** open with `mode=ro` (e.g. sqlite `file:...?mode=ro` and a busy timeout of 2 s or less). One quick read per run. Heavy aggregates (cum R, medians, skip counts) run on a **copy** of the DB or are cached and refreshed at most every 30 min.
4. **No inbound exposure:** no new ports, no Tailscale or Funnel, nothing listening. Outbound HTTPS only, to `pusrdsluaexhodkziwie.supabase.co`.
5. **Secrets:** never print, log, echo or commit `.env` values, the Telegram token, the chat ID, any `api.telegram.org/bot…` URL, or the ingest token. Secret-bearing files (`.env*`, `*.bak`, shell history, `/etc/status-pusher/env`) may only be touched with `grep -c` / `grep -l` / `stat`, never `cat`. **Ben types the new ingest token himself** (Phase 3). You never generate, see or paste it.
6. **No account identifiers in payloads:** no IG account IDs, API keys, hostnames or deal references beyond the internal trade id.
7. **Server changes only in the deploy window:** weekdays 16:20–21:30 UTC (00:20–05:30 KL), never 22:00–23:00 UTC (06:00–07:00 KL), never during the Asian day. Weekends are fine while the market is closed. Coordinate with dashboard #6 (shared cron file and compose).
8. **Gates before any deploy:** full test suite passes, ruff shows 0 new findings, protected paths have empty diffs, and the bot and nginx compose blocks are byte-identical to `main`.
9. If any step would need something outside these lines, **STOP and explain** instead of improvising.

## Phase 0: Read-only discovery (laptop, plus read-only VPS)

No edits, commits, deploys or restarts.

1. In `../trb-main` (deployed commit e04b6ea), find every Telegram send path: `grep -rn` for `sendMessage`, `telegram`, `_send_telegram`, `send_alert`, `notify` across `bot/ data/ scripts/ backend/ risk/ strategies/`. For each one, record file:line, function, sender (bot container / `scripts/daily_summary.py` / `feed_watchdog` / other), trigger, the **exact template** with its variables, `parse_mode`, and any emoji or prefixes.
2. Note whether any paper strategy or the old `/etc/cron.d/trading-watchdog` sends anything besides the daily summary (list its lines read-only).
3. On the VPS (read-only): from the last 14 days of the feed_watchdog and daily_summary logs and `docker logs bot --since 336h`, give **one real example of each message type** (token, chat ID and URLs removed) and counts per type. Don't open the DB for this.
4. Find, read-only: the DB file path and type, the trades table and v2 Asian-day tables (columns only), `asian_demo_blocks`, how dashboard #6 computes `v2.faults` (the 2026-12-10 ruling: `asian_demo_blocks` rows + REJECTED + FILL_UNKNOWN + ORDERING/EXITING stuck for more than 15 min), and where the bot logs ERROR lines.
5. Write `docs/TELEGRAM_MESSAGE_CATALOG.md` on a new branch `docs/telegram-catalog` (`git add` that one file only, no push).

**STOP.** Paste the full catalog file and a short summary of what you found in step 4. Wait for Ben to reply `continue`.

## Phase 1: Build the pusher (laptop, branch only)

Branch `feat/status-pusher` from `main`. Python standard library only (urllib, sqlite3, json, subprocess), no new dependencies. Suggested layout: `scripts/status_pusher.py`, `tests/test_status_pusher.py`, `deploy/status-pusher.cron`, `docs/STATUS_PUSHER.md`. Match dashboard #6's conventions if it already has a host-script pattern.

**Each run (cron every 2 min, wrapped in `flock -n` so runs never overlap, 25 s total budget):**

1. Load a small state file (`~/trading_bot/status-pusher/state.json`, 600): last seen trade ids and states, log offsets and timestamps, and what has already been sent.
2. Build the snapshot (schema 2, below) from: one short `mode=ro` DB read; `docker inspect bot` (StartedAt, RestartCount, State.Status); `docker logs bot --since <last run>` (counted, ERROR lines collected); the watchdog's and daily summary's own log files (last run time, messages sent since the last run); and the cached heavy aggregates.
3. Build events (shape below) for anything new since the last run.
4. POST once to the endpoint with a 10 s timeout. On failure, log one line (no secrets, no body) and exit 0. **No retry loop.** The next run catches up, because ids are deterministic and the endpoint ignores duplicates.
5. Save state only after a 200 response containing `"ok": true`.

**Endpoint**

```
POST https://pusrdsluaexhodkziwie.supabase.co/rest/v1/rpc/ingest_status
apikey: sb_publishable_fuJzCeZ7eOZLl8TZ91ayLg_tccttpVR        (public key, fine to commit)
Content-Type: application/json
Body: { "p_token": "<INGEST_TOKEN read at runtime from /etc/status-pusher/env>",
        "p_status": { ...snapshot... } | null,
        "p_alerts": [ ...events, max 50 per call... ] }
```

A wrong token returns 401/403. The token can only append data; it can't read anything.

**Snapshot (schema 2).** Every field is optional, all times are ISO-8601 UTC with `Z`, and the whole snapshot must stay under 64 KB.

```json
{ "schema": 2, "generated_at": "…Z",
  "strategies": [
    { "id": "v2", "name": "USDJPY v2", "instrument": "USDJPY", "mode": "demo",
      "phase": "Phase 1", "trades": 13, "target": 30, "cum_r": 7.86, "mean_r": 0.6,
      "median_cost_ratio": 0.92, "cost_kill": 2.0, "faults": 0,
      "skips": { "SKIP_NEWS": 3, "SKIP_INCOMPLETE": 1, "MISSED_STREAM_GAP": 0 },
      "today": { "fx_day": "2026-12-17", "state": "ARMED",
                 "range_high": 154.412, "range_low": 153.98,
                 "side": null, "entry": null, "stop": null, "target": null, "open_r": null,
                 "next_event": { "label": "Time exit", "at": "…Z" }, "note": null },
      "last_trades": [ { "fx_day": "…", "side": "LONG", "entry": 0, "exit": 0, "r": 1.42,
                         "cost_ratio": 0.88, "exit_reason": "TIME" } ] } ],
  "health": { "bot_started_at": "…Z", "restart_count": 0, "last_tick_at": "…Z",
              "ticks_last_15m": 412, "stream_drops_today": 1, "ig_session_errors_today": 0,
              "pricefeed_last_candle_at": "…Z", "watchdog_last_run_at": "…Z" },
  "calendar": { "ok": true, "next_event": { "name": "US CPI", "at": "…Z" }, "note": "…" },
  "paper": { "strategies": 13, "signals_today": 2 } }
```

- `today.state`: COLLECTING, ARMED, IN POSITION, EXITING, CLOSED, a skip code (SKIP_NEWS, SKIP_INCOMPLETE, MISSED_STREAM_GAP), REJECTED or FILL_UNKNOWN.
- `faults` must use **the same function as dashboard #6 and the daily summary**, so the three never disagree.
- `last_trades`: the newest 5, newest first.
- **`watchdog_last_run_at` is required.** The watchdog only speaks on problems, so this is the only way the app knows it's alive.
- `id` must be stable and lowercase. Other strategies can be added later as more entries; paper ones use `mode: "paper"`.

**Events** (`p_alerts` items):

```json
{ "id": "<deterministic dedupe id>", "ts": "…Z", "type": "trade.opened",
  "source": "bot|daily_summary|feed_watchdog|pusher", "severity": "info|warn|high",
  "title": "…", "body": "…", "fields": { "strategy": "v2", … },
  "telegram_text": "<exact Telegram text if known>" }
```

| type | from | fields | id |
|---|---|---|---|
| `trade.opened` | DB trades change | strategy, fx_day, trade_id, side, size, level, stop | `trade.opened:<trade_id>` |
| `trade.closed` | DB, once the fill is confirmed | strategy, fx_day, trade_id, side, r, level, pnl, reason (STOP/TIME) | `trade.closed:<trade_id>` |
| `bot.error` | ERROR lines in `docker logs bot` | strategy if known | `bot.error:<sha1(line)>` |
| `summary.daily` | daily_summary log, after its 23:00Z run | – (body = the text) | `summary.daily:<fx_day>` |
| `watchdog.price_stall` / `.calendar_alert` / `.calendar_info` / `.dropped_alert` | feed_watchdog log | – | `watchdog:<check>:<ts rounded to 15 min>` |
| `watchdog.test` | feed_watchdog `--test-send` | – | `watchdog.test:<ts>` |
| `day.skip` | DB day row closes with a skip code, or no trigger | strategy, fx_day, code | `day.skip:<strategy>:<fx_day>` |
| `pusher.online` | `--test-send` only | – | `pusher.online:<date>` |

- `severity: high` for bot.error and price_stall; `warn` for calendar_alert, dropped_alert, and a summary that lists problems; `info` otherwise.
- Title and body should mirror the Telegram text as closely as the catalog shows. **Never include anything from red line 5 or 6.** The endpoint also redacts token-shaped strings, but that's only a backstop.

**CLI flags:**
- `--dry-run`: build everything and print the JSON with `p_token` replaced by `"***"`. No network, no state write.
- `--test-send`: send only the `pusher.online` event.
- `--once`: one normal run, then exit.

**Tests** (run against a fixture copy of the DB, never the live file):
- Snapshot and event shapes; dedupe ids stay stable across runs.
- State resumes correctly after a failed POST (nothing lost, nothing doubled).
- Snapshot stays under 64 KB.
- Faults match #6's function on fixtures.
- **A secrets test** fails if any output contains `api.telegram.org`, a `\d{6,12}:[A-Za-z0-9_-]{30,}` pattern, or any value read from a fixture `.env`.
- DB opens with `mode=ro`, and a write attempt raises.
- An HTTP failure exits 0 and writes no state.

**`deploy/status-pusher.cron`** (host cron, not inside any container):

```
*/2 * * * * <user> /usr/bin/flock -n /tmp/status-pusher.lock /usr/bin/timeout 25 /usr/bin/python3 <path>/scripts/status_pusher.py --once >> <log> 2>&1
```

Logs go to a 600 file with logrotate (7 days). Write `docs/STATUS_PUSHER.md`: what it reads, what it sends, flags, the rollback steps, and the token revocation step.

**Optional and separate**, only if Ben and the trading-system chat agree: in `daily_summary.py` / `feed_watchdog`'s shared send helper, append each sent message as a JSON line to `~/trading_bot/alerts/outbox.jsonl` (600, rotated), so `telegram_text` is exact. That's a host-script change and needs its own gated deploy. Without it, parse their logs.

Run the gates (red line 8), plus `--dry-run` against a copy of today's DB on the laptop.

**STOP.** Report: the branch, files changed, gate results, a redacted `--dry-run` output, the rollback plan, and anything uncertain. Wait for Ben to reply `prepare server`.

## Phase 2: Prepare the VPS (any time; changes nothing running)

1. Copy the branch's script to its install path on the VPS. **Don't install the cron entry yet.**
2. Run `--dry-run` on the VPS, which reads the live DB with `mode=ro` once. Show the redacted output, and confirm the bot's StartedAt and RestartCount are unchanged before and after.

**STOP.** Ask Ben to run the commands below **himself**, in his own SSH session. Don't run them for him and never print the token. Wait for him to reply `token registered`. That happens after he has pasted only the hash into the Pulse app chat and that chat has confirmed it's registered.

```bash
sudo install -d -m 700 -o <user> -g <user> /etc/status-pusher
umask 077
printf 'INGEST_TOKEN=%s\n' "$(openssl rand -hex 32)" > /etc/status-pusher/env
chmod 600 /etc/status-pusher/env
( . /etc/status-pusher/env; printf %s "$INGEST_TOKEN" | sha256sum | cut -d' ' -f1 )   # prints ONLY the hash
```

Afterwards you may verify only with `stat -c '%a %U' /etc/status-pusher/env` (expect `600 <user>`) and `grep -c '^INGEST_TOKEN=' /etc/status-pusher/env` (expect `1`).

## Phase 3: Deploy (only in the window, only after Ben replies `deploy now`)

1. Check the time is inside red line 7's window. If it isn't, say so and wait.
2. Record the bot's StartedAt and RestartCount.
3. Run `--test-send` and show the HTTP status and response (expect 200 with `"ok": true`). Ben checks that "Status pusher online" appears in the app.
4. Run `--once` and show the response.
5. Install `deploy/status-pusher.cron` to `/etc/cron.d/status-pusher` (644, root-owned, trailing newline). Don't edit #6's cron file unless that was agreed.
6. Wait about 5 minutes. Show 2–3 log lines (no secrets) and confirm the bot's StartedAt and RestartCount are unchanged.
7. Log the deploy and the **2026-12-11 ruling** (outbound push of status and alerts to Supabase, approved by Ben, behind login and allowlist) in `docs/OPERATIONS_LOG.md`.

**Rollback (any time):** `sudo rm /etc/cron.d/status-pusher` stops it. Nothing in the bot changes. To revoke the key, tell the Pulse app chat to delete its hash. The app shows the pusher as stale (amber at 10 min, red at 30).

## Final report

Summarise for Ben: what's running, when it runs, what it reads, what it sends, where its log is, how to stop it, and any open items (e.g. the optional outbox change, BLS re-read before 2027-03-02). Include **nothing** secret.
