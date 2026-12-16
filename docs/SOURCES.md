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
Company, vendor and news-source marks: `logo` edge function (supabase/functions/logo). For an allowlisted
domain it reads the company's own site for its largest home-screen / manifest icon, falls back to Google's
favicon services, and stores the result in the public `logos` bucket (key v1/<domain>). The app loads the
stored copy first, then the function, then shows initials. Bump VERSION in the function to re-resolve all.
Logos with a solid coloured background fill their tile; small source icons are drawn smaller to stay sharp.
Resolution on 2026-12-16: 50 of 77 at >=96 px, 26 smaller (site blocks bots or only ships a small favicon),
kaspersky.com unresolved (initials).
Since 2026-12-16 every listed company has a bundled mark in web/public/brand: 51 vector marks from open icon
libraries (scripts/brand-icons.mjs + scripts/tighten-svgs.py) and 26 curated site icons (src/lib/brandRaster.ts),
picked from the logo-audit run (workflow .github/workflows/logo-audit.yml pushes candidates to the separate
`logo-audit` branch; it never touches main). Review page: /#/logos. New companies still go through the function.
Team logos and the NBA logo: ESPN logo CDN. Everything is cached by the service worker for 30 days.

## App icon
Original design, source in design/app-icon.html (rendered to web/public/*.png).
