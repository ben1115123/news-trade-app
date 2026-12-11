// Stores a trimmed NBA scoreboard (yesterday + today, US Eastern) and standings
// in public.nba_snapshot. Scheduled by pg_cron every 10 minutes.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const BASE = "https://site.api.espn.com/apis";

async function getJson(url: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "news-trade-app/1.0 (personal reader)", Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// YYYYMMDD in US Eastern, offset by `days`
function etDate(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  return parts.replaceAll("-", "");
}

// deno-lint-ignore no-explicit-any
function trimEvent(e: any) {
  const comp = e?.competitions?.[0] ?? {};
  // deno-lint-ignore no-explicit-any
  const side = (c: any) => {
    // deno-lint-ignore no-explicit-any
    const pts = (c?.leaders ?? []).find((l: any) => l?.name === "points" || l?.abbreviation === "PTS");
    const top = pts?.leaders?.[0];
    return {
      abbr: c?.team?.abbreviation ?? "",
      name: c?.team?.shortDisplayName ?? c?.team?.displayName ?? "",
      logo: c?.team?.logo ?? null,
      score: c?.score != null && c?.score !== "" ? Number(c.score) : null,
      record: c?.records?.[0]?.summary ?? null,
      winner: c?.winner === true,
      top_scorer: top ? { name: top?.athlete?.shortName ?? top?.athlete?.displayName, pts: Number(top?.value) } : null,
    };
  };
  // deno-lint-ignore no-explicit-any
  const competitors = comp?.competitors ?? [];
  // deno-lint-ignore no-explicit-any
  const home = competitors.find((c: any) => c?.homeAway === "home");
  // deno-lint-ignore no-explicit-any
  const away = competitors.find((c: any) => c?.homeAway === "away");
  return {
    id: e?.id,
    date: e?.date,
    state: e?.status?.type?.state ?? "pre", // pre | in | post
    detail: e?.status?.type?.shortDetail ?? "",
    headline: comp?.headlines?.[0]?.shortLinkText ?? comp?.notes?.[0]?.headline ?? null,
    broadcast: comp?.broadcasts?.[0]?.names?.[0] ?? null,
    home: side(home),
    away: side(away),
  };
}

// deno-lint-ignore no-explicit-any
function statMap(stats: any[]): Record<string, string> {
  const m: Record<string, string> = {};
  for (const s of stats ?? []) {
    const key = s?.name ?? s?.type ?? s?.abbreviation;
    if (key) m[key] = s?.displayValue ?? s?.summary ?? String(s?.value ?? "");
    if (s?.type) m[s.type] = s?.displayValue ?? s?.summary ?? String(s?.value ?? "");
  }
  return m;
}

// deno-lint-ignore no-explicit-any
function trimStandings(j: any) {
  // deno-lint-ignore no-explicit-any
  return (j?.children ?? []).map((conf: any) => {
    // deno-lint-ignore no-explicit-any
    const teams = (conf?.standings?.entries ?? []).map((en: any) => {
      const s = statMap(en?.stats);
      return {
        abbr: en?.team?.abbreviation ?? "",
        name: en?.team?.shortDisplayName ?? en?.team?.displayName ?? "",
        logo: en?.team?.logos?.[0]?.href ?? null,
        wins: Number(s.wins ?? 0),
        losses: Number(s.losses ?? 0),
        pct: s.winPercent ?? "",
        gb: s.gamesBehind ?? "",
        streak: s.streak ?? "",
        last10: s.lasttengames ?? s["Last Ten Games"] ?? s.L10 ?? "",
        seed: Number(s.playoffSeed ?? 0) || null,
      };
    });
    // deno-lint-ignore no-explicit-any
    teams.sort((a: any, b: any) => (a.seed ?? 99) - (b.seed ?? 99) || b.wins - a.wins);
    return { name: conf?.name ?? conf?.abbreviation ?? "", teams };
  });
}

Deno.serve(async () => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const report: Record<string, string | number> = {};

  try {
    const [yday, today] = await Promise.all([
      getJson(`${BASE}/site/v2/sports/basketball/nba/scoreboard?dates=${etDate(-1)}`),
      getJson(`${BASE}/site/v2/sports/basketball/nba/scoreboard?dates=${etDate(0)}`),
    ]);
    const data = {
      yesterday: { date: etDate(-1), games: (yday?.events ?? []).map(trimEvent) },
      today: { date: etDate(0), games: (today?.events ?? []).map(trimEvent) },
    };
    const { error } = await supabase
      .from("nba_snapshot")
      .upsert({ kind: "scoreboard", data, updated_at: new Date().toISOString() });
    report.scoreboard = error ? `error: ${error.message}` : data.yesterday.games.length + data.today.games.length;
  } catch (e) {
    report.scoreboard = `error: ${String(e).slice(0, 160)}`;
  }

  try {
    const st = await getJson(`${BASE}/v2/sports/basketball/nba/standings`);
    const data = { conferences: trimStandings(st) };
    const { error } = await supabase
      .from("nba_snapshot")
      .upsert({ kind: "standings", data, updated_at: new Date().toISOString() });
    report.standings = error ? `error: ${error.message}` : data.conferences.length;
  } catch (e) {
    report.standings = `error: ${String(e).slice(0, 160)}`;
  }

  const ok = !Object.values(report).some((v) => typeof v === "string");
  return new Response(JSON.stringify({ ok, report }), {
    status: ok ? 200 : 207,
    headers: { "Content-Type": "application/json" },
  });
});
