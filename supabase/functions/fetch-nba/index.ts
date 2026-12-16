// Stores a trimmed NBA scoreboard (yesterday, today, tomorrow in US Eastern), standings and the
// league injury list in public.nba_snapshot. Scheduled by pg_cron every 10 minutes.
// Each part records its run in public.feed_health.
// ?mode=live (every 15 s, only while a game is on): refreshes yesterday + today's scoreboard and
// writes only when something changed, so each write is a real score change pushed over Realtime.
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
  const leader = (c: any, ...names: string[]) => {
    // deno-lint-ignore no-explicit-any
    const cat = (c?.leaders ?? []).find((l: any) => names.includes(l?.name) || names.includes(l?.abbreviation));
    const top = cat?.leaders?.[0];
    return top
      ? { name: top?.athlete?.shortName ?? top?.athlete?.displayName ?? "", value: Number(top?.value), headshot: top?.athlete?.headshot ?? null }
      : null;
  };
  // deno-lint-ignore no-explicit-any
  const side = (c: any) => {
    const pts = leader(c, "points", "PTS");
    return {
      abbr: c?.team?.abbreviation ?? "",
      name: c?.team?.shortDisplayName ?? c?.team?.displayName ?? "",
      logo: c?.team?.logo ?? null,
      color: c?.team?.color ? `#${c.team.color}` : null,
      score: c?.score != null && c?.score !== "" ? Number(c.score) : null,
      record: c?.records?.[0]?.summary ?? null,
      winner: c?.winner === true,
      // deno-lint-ignore no-explicit-any
      linescores: (c?.linescores ?? []).map((l: any) => Number(l?.value ?? l?.displayValue ?? 0)),
      top_scorer: pts ? { name: pts.name, pts: pts.value } : null,
      leaders: {
        pts: pts,
        reb: leader(c, "rebounds", "REB"),
        ast: leader(c, "assists", "AST"),
      },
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
    period: Number(e?.status?.period ?? 0),
    clock: e?.status?.displayClock ?? null,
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

// deno-lint-ignore no-explicit-any
function trimInjuries(j: any) {
  const out = [];
  for (const team of j?.injuries ?? []) {
    for (const inj of team?.injuries ?? []) {
      const a = inj?.athlete ?? {};
      const d = inj?.details ?? {};
      out.push({
        id: String(inj?.id ?? `${a?.displayName}-${team?.id}`),
        team: a?.team?.abbreviation ?? "",
        team_name: team?.displayName ?? a?.team?.displayName ?? "",
        player: a?.displayName ?? "",
        short: a?.shortName ?? a?.displayName ?? "",
        pos: a?.position?.abbreviation ?? null,
        headshot: a?.headshot?.href ?? null,
        status: inj?.status ?? d?.fantasyStatus?.description ?? "",
        injury: [d?.side, d?.type].filter(Boolean).join(" ") || null,
        detail: d?.detail ?? null,
        return_date: d?.returnDate ?? null,
        updated: inj?.date ?? null,
        note: typeof inj?.shortComment === "string" ? inj.shortComment.slice(0, 240) : null,
      });
    }
  }
  // newest updates first
  out.sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  return out;
}

// JSON with sorted keys: Postgres jsonb reorders keys, so plain JSON.stringify never matches the stored copy.
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Record<string, unknown>).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

// deno-lint-ignore no-explicit-any
async function liveUpdate(supabase: any): Promise<Response> {
  try {
    const bust = `&_=${Math.floor(Date.now() / 10_000)}`; // defeat stale CDN copies, at most one new URL per 10 s
    const [yday, today, cur] = await Promise.all([
      getJson(`${BASE}/site/v2/sports/basketball/nba/scoreboard?dates=${etDate(-1)}${bust}`),
      getJson(`${BASE}/site/v2/sports/basketball/nba/scoreboard?dates=${etDate(0)}${bust}`),
      supabase.from("nba_snapshot").select("data").eq("kind", "scoreboard").maybeSingle(),
    ]);
    const prev = cur?.data?.data ?? {};
    const data = {
      yesterday: { date: etDate(-1), games: (yday?.events ?? []).map(trimEvent) },
      today: { date: etDate(0), games: (today?.events ?? []).map(trimEvent) },
      tomorrow: prev.tomorrow ?? { date: etDate(1), games: [] },
    };
    const changed = stable([data.yesterday, data.today]) !== stable([prev.yesterday ?? null, prev.today ?? null]);
    if (changed) {
      const { error } = await supabase
        .from("nba_snapshot")
        .upsert({ kind: "scoreboard", data, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      // A successful change clears any failure streak from earlier live runs.
      await supabase.rpc("record_feed_run", { p_source: "ESPN scoreboard", p_category: "nba", p_ok: true });
    }
    return new Response(JSON.stringify({ ok: true, mode: "live", changed }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    await supabase.rpc("record_feed_run", { p_source: "ESPN scoreboard", p_category: "nba", p_ok: false, p_error: `live: ${String(e).slice(0, 180)}` });
    return new Response(JSON.stringify({ ok: false, mode: "live", error: String(e).slice(0, 200) }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
}

Deno.serve(async (req) => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  if (new URL(req.url).searchParams.get("mode") === "live") return liveUpdate(supabase);
  const report: Record<string, string | number> = {};

  try {
    const [yday, today, tmrw] = await Promise.all([
      getJson(`${BASE}/site/v2/sports/basketball/nba/scoreboard?dates=${etDate(-1)}`),
      getJson(`${BASE}/site/v2/sports/basketball/nba/scoreboard?dates=${etDate(0)}`),
      getJson(`${BASE}/site/v2/sports/basketball/nba/scoreboard?dates=${etDate(1)}`),
    ]);
    const data = {
      yesterday: { date: etDate(-1), games: (yday?.events ?? []).map(trimEvent) },
      today: { date: etDate(0), games: (today?.events ?? []).map(trimEvent) },
      tomorrow: { date: etDate(1), games: (tmrw?.events ?? []).map(trimEvent) },
    };
    const { error } = await supabase
      .from("nba_snapshot")
      .upsert({ kind: "scoreboard", data, updated_at: new Date().toISOString() });
    report.scoreboard = error ? `error: ${error.message}` : data.yesterday.games.length + data.today.games.length + data.tomorrow.games.length;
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

  try {
    const inj = await getJson(`${BASE}/site/v2/sports/basketball/nba/injuries`);
    const data = { players: trimInjuries(inj), source_updated: inj?.timestamp ?? null };
    const { error } = await supabase
      .from("nba_snapshot")
      .upsert({ kind: "injuries", data, updated_at: new Date().toISOString() });
    report.injuries = error ? `error: ${error.message}` : data.players.length;
  } catch (e) {
    report.injuries = `error: ${String(e).slice(0, 160)}`;
  }

  // Per-part health for the app's failing-source banner.
  await Promise.all(
    Object.entries(report).map(([part, v]) =>
      supabase.rpc("record_feed_run", {
        p_source: `ESPN ${part}`,
        p_category: "nba",
        p_ok: typeof v === "number",
        p_error: typeof v === "string" ? v : null,
        p_count: typeof v === "number" ? v : null,
      }),
    ),
  );

  const ok = !Object.values(report).some((v) => typeof v === "string");
  return new Response(JSON.stringify({ ok, report }), {
    status: ok ? 200 : 207,
    headers: { "Content-Type": "application/json" },
  });
});
