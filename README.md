# Pulse: bot status, cyber news and NBA news (PWA)

Ben's phone app. Install it from the browser with "Add to Home Screen".

| Tab | Data | Access |
|---|---|---|
| **Bot** | Trading-bot status snapshots and alerts that the VPS pushes in (`bot_status`, `bot_alerts`) | Logged in **and** email on `allowed_users` (RLS) |
| **Cyber** | The Hacker News, BleepingComputer, Krebs, SecurityWeek, CISA KEV (`news_items`, category `cyber`) | Public read |
| **NBA** | News from ESPN, CBS, Yahoo and HoopsHype, auto-tagged trade / injury / milestone / streak / signing / rumor; scores; standings | Public read |

## Layout

```
web/                     Vite + React + TS PWA (deployed by Vercel, root dir = web)
supabase/migrations/     schema, RLS, cron jobs (already applied to project pusrdsluaexhodkziwie)
supabase/functions/      fetch-news (every 30 min), fetch-nba (every 10 min)
docs/SERVER_HANDOVER.md  what the VPS must send, and how (for the trading-system chat)
```

## How data flows

- **News and NBA:** `pg_cron` calls the edge functions, which upsert into Postgres. The app reads with the publishable key.
- **Bot:** the VPS pusher calls `rpc/ingest_status` with an append-only token (only its SHA-256 is stored in `private.ingest_tokens`). The app reads the data behind login, with realtime updates.
- **Nothing in this repo is secret.** The publishable key is meant to be public, and all access control lives in RLS.

## Feed quality rules (no redeploy needed)

Tagging, noise filtering and duplicate merging run in a database trigger on `news_items`:
- `private.news_tag_rules` holds one regex per (category, tag). Edit it to change what gets tagged.
- `private.news_noise_rules` holds title regexes that are dropped on insert (betting promos, fantasy, highlight videos, threads, webinars).
- **Duplicates:** the same story from another outlet within 36 h, with title similarity of 0.5 or more (pg_trgm), is attached to the first one (`duplicate_of`). The app reads `public.news_feed`, which shows primaries only, with `also_sources`.

```sql
update private.news_tag_rules set pattern = '...' where category = 'nba' and tag = 'trade';
insert into private.news_noise_rules values ('nba', 'my rule', '(some phrase)');
```

## Admin snippets (SQL)

```sql
-- allow an account to see bot data
insert into public.allowed_users (email) values ('you@example.com');
-- register / revoke the VPS token (hash only)
insert into private.ingest_tokens (token_sha256, label) values ('<sha256>', 'vps');
delete from private.ingest_tokens where label = 'vps';
-- fetcher health
select id, status_code, left(content::text, 300) from net._http_response order by id desc limit 10;
```

## Local dev

```bash
cd web && npm install && npm run dev
```
