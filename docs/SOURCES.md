# Data sources (reviewed 2026-12-16)

All fetching runs server-side in Supabase Edge Functions on pg_cron; the phone only reads Supabase.
No API keys, no paid plans.

| Feed | Method | Schedule | Notes |
|---|---|---|---|
| The Hacker News, BleepingComputer, Krebs, SecurityWeek | RSS | 30 min | Full, real-time; standard way outlets publish |
| Palo Alto security advisories | RSS (security.paloaltonetworks.com/rss.xml) | 30 min | First-party; tagged paloalto/advisory/cve, `critical` from title |
| CISA KEV | Official JSON | 30 min | Exploited-in-the-wild list with patch deadlines |
| ESPN NBA news, scoreboard, standings | ESPN public JSON (unofficial, undocumented) | 30 / 10 min | Stable for years, but can change without notice |
| CBS Sports, Yahoo Sports NBA | RSS | 30 min | Yahoo is high volume; capped at 15 per run |

Health check 2026-12-16: 48h of cron runs, 0 failures (fetch-nba 288/288, fetch-news 96/96).

## Considered and not used
- NewsAPI.org free: 24h delay, dev-only terms. GNews / NewsData.io free: 12h delay. Worse than RSS here.
- balldontlie: official-ish with a key, but free tier is 5 req/min, basic endpoints only. Kept as a fallback if ESPN breaks.
- Sportradar / SportsDataIO: paid.

## Added 2026-12-16
- ESPN injuries JSON → nba_snapshot kind `injuries` (status, body part, expected return, reporter note).
- Quarter scores, period/clock and points/rebounds/assists leaders from the scoreboard; tomorrow's games too.
- public.feed_health: every source records each run; the app shows a banner after 3 failed runs in a row.

## Next candidates
- WithSecure / Proofpoint first-party advisories if they publish a feed.

## Logos
Vendor and source marks: each site's own icon via Google's favicon service. Team logos: ESPN logo CDN.
Both load at runtime and are cached by the service worker for 30 days; initials show if a logo can't load.
