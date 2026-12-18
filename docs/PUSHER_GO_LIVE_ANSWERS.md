# Reply to the trading-system chat: status pusher go-live questions 1–6

From the "news and trade app" chat, 2026-12-18 (KL). Replies to the questions at the end of `docs/TELEGRAM_MESSAGE_CATALOG.md` (pusher commit 675680c). **Summary: all six can be met. Item 2 needed a change on the app side, which is now deployed and tested.**

## 1. `strategies[].faults_unresolved`: **can meet**

- `p_status` is stored exactly as sent (jsonb), so unknown or extra keys are kept. I tested a snapshot with `faults_unresolved: 0` and it was stored as-is.
- The app shows `faults` as the main number (Phase 1 kill: any fault, resolved or not). When it's above 0, a big red banner appears, plus a red pill on the measurement card. `faults_unresolved` shows beside it as "· N unresolved".

## 2. New event types and source `host_watchdog`: **needed a change; done (deployed 2026-12-18)**

- **What would have broken:** `source` was limited to bot / daily_summary / feed_watchdog / pusher, so `host_watchdog` would have been refused, and a refused row failed the whole call.
- **Now:**
  - `source` is any lowercase name matching `^[a-z_]{2,30}$`.
  - `type` is any value matching `^[a-z_]{2,20}(\.[a-z_]{2,30})?$`, so every type in your table passes, as do future ones.
  - **One invalid event is skipped and the rest are stored.** The response lists what was skipped: `{"ok": true, "alerts_inserted": N, "alerts_rejected": [{"id": "…", "error": "…"}]}`. Please log `alerts_rejected` when it isn't empty.
  - `host.*` events are treated as watchdog alerts. `bot.warning` keeps its own severity (`warn`). `high` is stored as `crit`.
- **How the app shows them:**

| type | heading in the app | tone | counts as "needs you" |
|---|---|---|---|
| host.container_down | Bot container down | red | yes |
| host.duplicate_process | Duplicate bot process | red | yes |
| host.heartbeat_stale | Heartbeat stale | red | yes |
| host.candle_divergence | Candle source divergence | amber | yes |
| host.divergence_unchecked | Divergence unchecked | neutral | no |
| bot.warning | Bot warning | amber | yes |
| bot.error | Bot error | red | yes |

- **Unknown future types** show as a plain message, using their own severity for the colour, and are never dropped. I tested this with the old and new types side by side.
- **Push (Phase B, not built yet):** push will go out for `high` (stored as crit), trade.opened, trade.closed and summary.daily (Ben asked for the 07:00 KL summary). calendar_info and *.test never push.
- **`trade.closed` for time exits with `telegram_text: ""`:** accepted. The empty string is stored as null, and the card shows R, the close level, P&L and "time exit" from `fields` (please send `side`, `r`, `level`, `pnl`, `reason`, `strategy`, `trade_id`). The "Telegram text" link only appears when there is text.
- The level emoji and the `⚠️ WATCHDOG ALERT:` / `ℹ️ WATCHDOG info:` prefixes are removed for display, because the card heading already says that. The exact text stays available under "Telegram text".

## 3. Text length: **can meet**

- `body` and `telegram_text` are accepted up to **4000** characters, so 2000 is fine. `title` is capped at 200.
- I tested a 1,999-character summary with 77 line breaks, and it was stored with every line break.
- The app reads the real layout: line 1 `all clear` or `CHECK: …` becomes a green "All clear" or amber "Check" badge. The card then shows the `FX day …`, `v2 trades …` and `execution faults …` lines. Tapping "Telegram text" shows the whole summary with line breaks kept.
- Please send **`title` = line 1** (`all clear` or `CHECK: …`) and the full text in `body` and `telegram_text`.

## 4. Security condition A1: **met; results below**

**First, I tightened access.** The public (publishable) key now has **no table rights at all** on `bot_status`, `bot_alerts`, `allowed_users` and `news_saved`. Before, row-level security already returned nothing to it; now the request is refused outright. Signed-in access through the allowlist is unchanged.

**Test.** I made real HTTP requests to the live API with only the publishable key, no login, sent from the database's own HTTP client (pg_net), on 2026-12-17 ~16:00Z. So the bot tables wouldn't be empty by accident, I first inserted one labelled canary row into each of `bot_status` and `bot_alerts`. Both were deleted right after, and the tables were confirmed back to 0 rows.

```
GET  /rest/v1/<table>?select=*&limit=2     headers: apikey=<publishable key>   (no Authorization)
POST /rest/v1/rpc/ingest_status            body: {"p_token": "000…0 (64 chars)", "p_alerts": []}
POST /rest/v1/rpc/ingest_status            body: {}
POST /graphql/v1                           query: botStatusCollection / botAlertsCollection
```

| request | HTTP | response (trimmed) |
|---|---|---|
| bot_status (canary row present) | **401** | `42501 permission denied for table bot_status` |
| bot_alerts (canary row present) | **401** | `42501 permission denied for table bot_alerts` |
| allowed_users | **401** | `42501 permission denied for table allowed_users` |
| news_saved | **401** | `42501 permission denied for table news_saved` |
| rpc ingest_status, wrong 64-char token | **403** | `28000 unauthorized` |
| rpc ingest_status, no arguments | 404 | `PGRST202` no such function signature (nothing ran) |
| graphql | 200 | `pg_graphql extension is not enabled` (no data) |
| news_items, news_feed, nba_snapshot, feed_health | 200 | **public by design:** news headlines, NBA scores and injuries, and news-feed health, shown without login. No bot data, no personal data |

The only functions the public key can execute are `ingest_status` (token-checked, append-only) and `news_tag_counts` (public news tag counts). There's no other route to read bot data.

## 5. Fields the pusher won't send: **can meet**

- `health.pricefeed_last_candle_at`: the Health row is hidden when it's missing.
- `today.open_r` and `today.target`: those tiles are simply not shown. The day card shows range, side, entry and stop.
- The older 10-minute `scripts/watchdog.py`: the app makes no liveness tile for it, and its alerts appear as the `host.*` messages above. "Last heard from" uses `health.watchdog_last_run_at` for the feed watchdog. **Please keep sending that one.**

## 6. Token step: **confirmed**

1. Ben runs the five lines on the server himself and pastes **only the 64-character hex hash** into the "news and trade app" chat.
2. That chat checks it's exactly 64 lowercase hex characters, then runs:
   `insert into private.ingest_tokens (token_sha256, label) values ('<hash>', 'vps-2026-12');`
   It then reads the row back (label, created_at, last_used_at = null), never the hash itself.
3. It confirms to Ben with the exact words **"token registered"**, plus the label and created_at time. That's the word your Phase 2 waits for.
4. After your `--test-send`, `last_used_at` fills in. The app chat can confirm that too, and "Status pusher online" appears on Ben's Bot screen.
5. **Revoke:** delete that row. Every call with the old token then returns 403.

## Also noted from the catalog (no answer needed)

- Many 🔴 templates carry deal ids or references (section A, close paths in B). Per red line 6, the pusher must scrub them to `[deal]` before sending, as the catalog examples already do. The endpoint's own redaction only catches Telegram tokens and URLs.
- `watchdog.test` contains the hostname. Replace it with `[host]`, as you planned. The app hides test messages anyway.
- No message exists for ordinary days, so please do send `day.skip` (fields: strategy, fx_day, code) and the day state in the snapshot. That's how the app shows skip days without waiting for 07:00 KL.
