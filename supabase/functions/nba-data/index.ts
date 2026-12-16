// GET /functions/v1/nba-data?type=day&date=YYYYMMDD   -> that day's games (US Eastern date)
// GET /functions/v1/nba-data?type=game&id=<event id>  -> one game's box score
// GET /functions/v1/nba-data?type=team&team=<abbr>    -> team info, season results/schedule, roster
// Public NBA data from ESPN's site API, trimmed and cached in private.nba_cache (live games 15 s,
// finished games 7 days). Inputs are strictly validated, so this can't be used to fetch anything else.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const TEAMS = new Set(
  "atl bos bkn cha chi cle dal den det gs hou ind lac lal mem mia mil min no ny okc orl phi phx por sac sa tor utah wsh".split(" "),
);

// deno-lint-ignore no-explicit-any
type J = any;

async function getJson(url: string): Promise<J> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "news-trade-app/1.0 (personal reader)", Accept: "application/json" } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const etToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).replaceAll("-", "");

function side(c: J) {
  const lead = (names: string[]) => {
    const cat = (c?.leaders ?? []).find((l: J) => names.includes(l?.name) || names.includes(l?.abbreviation));
    const top = cat?.leaders?.[0];
    return top ? { name: top?.athlete?.shortName ?? top?.athlete?.displayName ?? "", value: Number(top?.value), headshot: top?.athlete?.headshot ?? null, id: top?.athlete?.id ?? null } : null;
  };
  return {
    id: c?.team?.id ?? null,
    abbr: c?.team?.abbreviation ?? "",
    name: c?.team?.shortDisplayName ?? c?.team?.displayName ?? "",
    logo: c?.team?.logo ?? c?.team?.logos?.[0]?.href ?? null,
    color: c?.team?.color ? `#${c.team.color}` : null,
    score: num(c?.score?.value ?? c?.score),
    record: c?.records?.[0]?.summary ?? c?.record?.[0]?.summary ?? null,
    winner: c?.winner === true,
    linescores: (c?.linescores ?? []).map((l: J) => Number(l?.value ?? l?.displayValue ?? 0)),
    leaders: { pts: lead(["points", "PTS"]), reb: lead(["rebounds", "REB"]), ast: lead(["assists", "AST"]) },
  };
}

function trimEvent(e: J) {
  const comp = e?.competitions?.[0] ?? {};
  const cs = comp?.competitors ?? [];
  return {
    id: e?.id,
    date: e?.date,
    state: e?.status?.type?.state ?? "pre",
    detail: e?.status?.type?.shortDetail ?? "",
    period: Number(e?.status?.period ?? 0),
    clock: e?.status?.displayClock ?? null,
    headline: comp?.headlines?.[0]?.shortLinkText ?? comp?.notes?.[0]?.headline ?? null,
    broadcast: comp?.broadcasts?.[0]?.names?.[0] ?? null,
    home: side(cs.find((c: J) => c?.homeAway === "home")),
    away: side(cs.find((c: J) => c?.homeAway === "away")),
  };
}

async function day(date: string) {
  const j = await getJson(`${BASE}/scoreboard?dates=${date}`);
  const games = (j?.events ?? []).map(trimEvent);
  const today = etToday();
  const live = games.some((g: J) => g.state === "in");
  const ttl = live ? 15 : date < today ? (games.every((g: J) => g.state === "post") ? 7 * 86400 : 300) : date === today ? 60 : 1800;
  return { data: { date, games }, ttl };
}

async function game(id: string) {
  const j = await getJson(`${BASE}/summary?event=${id}`);
  const comp = j?.header?.competitions?.[0] ?? {};
  const cs = comp?.competitors ?? [];
  const status = comp?.status ?? {};
  const teamStats = (j?.boxscore?.teams ?? []).map((t: J) => ({
    id: t?.team?.id,
    abbr: t?.team?.abbreviation,
    stats: (t?.statistics ?? []).map((s: J) => ({ name: s?.name, label: s?.label ?? s?.abbreviation, value: s?.displayValue })),
  }));
  const players = (j?.boxscore?.players ?? []).map((t: J) => {
    const block = t?.statistics?.[0] ?? {};
    return {
      id: t?.team?.id,
      abbr: t?.team?.abbreviation,
      labels: block?.labels ?? [],
      athletes: (block?.athletes ?? []).map((a: J) => ({
        id: a?.athlete?.id,
        name: a?.athlete?.displayName,
        short: a?.athlete?.shortName,
        pos: a?.athlete?.position?.abbreviation ?? null,
        jersey: a?.athlete?.jersey ?? null,
        headshot: a?.athlete?.headshot?.href ?? null,
        starter: a?.starter === true,
        dnp: a?.didNotPlay === true,
        reason: a?.reason ?? null,
        stats: a?.stats ?? [],
      })),
    };
  });
  const state = status?.type?.state ?? "pre";
  const data = {
    id,
    date: comp?.date,
    state,
    detail: status?.type?.shortDetail ?? status?.type?.detail ?? "",
    period: Number(status?.period ?? 0),
    clock: status?.displayClock ?? null,
    home: side(cs.find((c: J) => c?.homeAway === "home")),
    away: side(cs.find((c: J) => c?.homeAway === "away")),
    teamStats,
    players,
    venue: j?.gameInfo?.venue?.fullName ?? null,
    city: [j?.gameInfo?.venue?.address?.city, j?.gameInfo?.venue?.address?.state].filter(Boolean).join(", ") || null,
    attendance: j?.gameInfo?.attendance ?? null,
    headline: j?.article?.headline ?? j?.header?.competitions?.[0]?.headlines?.[0]?.shortLinkText ?? null,
    recap: typeof j?.article?.description === "string" ? j.article.description.slice(0, 400) : null,
    series: comp?.series?.summary ?? null,
  };
  const ttl = state === "in" ? 15 : state === "post" ? 7 * 86400 : 600;
  return { data, ttl };
}

async function team(abbr: string) {
  const info = await getJson(`${BASE}/teams/${abbr}`);
  const t = info?.team ?? {};
  const id = t?.id;
  const [sched, roster] = await Promise.all([getJson(`${BASE}/teams/${id}/schedule`), getJson(`${BASE}/teams/${id}/roster`)]);
  const items = t?.record?.items ?? [];
  const stat = (item: J, name: string) => item?.stats?.find((s: J) => s?.name === name)?.value ?? null;
  const total = items.find((i: J) => i?.type === "total") ?? items[0];
  const home = items.find((i: J) => i?.type === "home");
  const road = items.find((i: J) => i?.type === "road");
  const games = (sched?.events ?? []).map((e: J) => {
    const comp = e?.competitions?.[0] ?? {};
    const cs = comp?.competitors ?? [];
    const us = cs.find((c: J) => c?.team?.id === id) ?? {};
    const them = cs.find((c: J) => c?.team?.id !== id) ?? {};
    const st = comp?.status?.type ?? e?.status?.type ?? {};
    return {
      id: e?.id,
      date: e?.date,
      state: st?.state ?? "pre",
      detail: st?.shortDetail ?? "",
      home: us?.homeAway === "home",
      us: num(us?.score?.value ?? us?.score?.displayValue ?? us?.score),
      them: num(them?.score?.value ?? them?.score?.displayValue ?? them?.score),
      win: us?.winner === true ? true : them?.winner === true ? false : null,
      opp: {
        id: them?.team?.id ?? null,
        abbr: them?.team?.abbreviation ?? "",
        name: them?.team?.shortDisplayName ?? them?.team?.displayName ?? "",
        logo: them?.team?.logos?.[0]?.href ?? them?.team?.logo ?? null,
      },
      broadcast: comp?.broadcasts?.[0]?.media?.shortName ?? comp?.broadcasts?.[0]?.names?.[0] ?? null,
    };
  });
  const players = (roster?.athletes ?? []).flatMap((a: J) => (Array.isArray(a?.items) ? a.items : [a])).map((a: J) => ({
    id: a?.id,
    name: a?.displayName,
    short: a?.shortName,
    jersey: a?.jersey ?? null,
    pos: a?.position?.abbreviation ?? null,
    headshot: a?.headshot?.href ?? null,
    age: a?.age ?? null,
    height: a?.displayHeight ?? null,
    weight: a?.displayWeight ?? null,
    exp: a?.experience?.years ?? null,
    college: a?.college?.name ?? null,
    injury: a?.injuries?.[0] ? { status: a.injuries[0]?.status ?? null, detail: a.injuries[0]?.details?.type ?? null } : null,
  }));
  const data = {
    id,
    abbr: (t?.abbreviation ?? abbr).toUpperCase(),
    name: t?.displayName,
    short: t?.shortDisplayName ?? t?.name,
    location: t?.location,
    color: t?.color ? `#${t.color}` : null,
    alt: t?.alternateColor ? `#${t.alternateColor}` : null,
    logo: t?.logos?.[0]?.href ?? null,
    record: total?.summary ?? null,
    standing: t?.standingSummary ?? null,
    home: home?.summary ?? null,
    road: road?.summary ?? null,
    streak: stat(total, "streak"),
    ppg: stat(total, "avgPointsFor"),
    oppg: stat(total, "avgPointsAgainst"),
    diff: stat(total, "differential") ?? stat(total, "pointDifferential"),
    season: sched?.season?.displayName ?? null,
    games,
    players,
    coach: roster?.coach?.[0] ? `${roster.coach[0].firstName ?? ""} ${roster.coach[0].lastName ?? ""}`.trim() : null,
  };
  return { data, ttl: games.some((g: J) => g.state === "in") ? 30 : 600 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const u = new URL(req.url);
  const type = u.searchParams.get("type");
  let key: string;
  let run: () => Promise<{ data: unknown; ttl: number }>;
  if (type === "day") {
    const date = u.searchParams.get("date") ?? "";
    if (!/^20\d{6}$/.test(date)) return new Response("bad date", { status: 400, headers: CORS });
    key = `day:${date}`;
    run = () => day(date);
  } else if (type === "game") {
    const id = u.searchParams.get("id") ?? "";
    if (!/^\d{6,12}$/.test(id)) return new Response("bad id", { status: 400, headers: CORS });
    key = `game:${id}`;
    run = () => game(id);
  } else if (type === "team") {
    const abbr = (u.searchParams.get("team") ?? "").toLowerCase();
    if (!TEAMS.has(abbr)) return new Response("bad team", { status: 400, headers: CORS });
    key = `team:${abbr}`;
    run = () => team(abbr);
  } else {
    return new Response("bad type", { status: 400, headers: CORS });
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const cached = await sb.rpc("nba_cache_get", { p_key: key });
  if (cached.data) {
    return new Response(JSON.stringify(cached.data), { headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "public, max-age=10", "X-Cache": "hit" } });
  }
  try {
    const { data, ttl } = await run();
    const put = await sb.rpc("nba_cache_put", { p_key: key, p_data: data, p_ttl_seconds: ttl });
    if (put.error) console.error("[nba-data] cache put failed", key, put.error.message);
    return new Response(JSON.stringify(data), {
      headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": `public, max-age=${Math.min(ttl, 60)}`, "X-Cache": "miss" },
    });
  } catch (e) {
    console.error("[nba-data] fetch failed", key, String(e));
    return new Response(JSON.stringify({ error: String(e).slice(0, 200) }), { status: 502, headers: { ...CORS, "Content-Type": "application/json" } });
  }
});
