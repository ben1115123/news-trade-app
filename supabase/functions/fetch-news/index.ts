// Pulls cybersecurity and NBA news into public.news_items.
// Scheduled by pg_cron every 30 minutes (see migrations). Safe to call by hand.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { XMLParser } from "npm:fast-xml-parser@4.5.1";

type Category = "cyber" | "nba";
type Item = {
  category: Category;
  source: string;
  title: string;
  url: string;
  summary: string | null;
  image_url: string | null;
  tags: string[];
  published_at: string;
};

const RSS_FEEDS: { category: Category; source: string; url: string }[] = [
  { category: "cyber", source: "The Hacker News", url: "https://feeds.feedburner.com/TheHackersNews" },
  { category: "cyber", source: "BleepingComputer", url: "https://www.bleepingcomputer.com/feed/" },
  { category: "cyber", source: "Krebs on Security", url: "https://krebsonsecurity.com/feed/" },
  { category: "cyber", source: "SecurityWeek", url: "https://www.securityweek.com/feed/" },
  { category: "nba", source: "CBS Sports", url: "https://www.cbssports.com/rss/headlines/nba/" },
  { category: "nba", source: "Yahoo Sports", url: "https://sports.yahoo.com/nba/rss/" },
  { category: "nba", source: "HoopsHype", url: "https://hoopshype.com/feed/" },
];

const ESPN_NBA_NEWS = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news?limit=50";
const CISA_KEV = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";

const TAG_RULES: Record<Category, [string, RegExp][]> = {
  cyber: [
    ["zero-day", /\b(zero[- ]day|0[- ]day)\b/i],
    ["ransomware", /ransomware/i],
    ["breach", /\b(breach|leak(ed)?|stolen data|data theft|exposed)\b/i],
    ["cve", /\bCVE-\d{4}-\d{4,}\b/i],
    ["exploited", /\b(actively exploited|exploited in the wild|under attack|KEV)\b/i],
    ["malware", /\b(malware|botnet|trojan|stealer|backdoor|rat)\b/i],
    ["phishing", /\b(phishing|smishing|bec|business email compromise)\b/i],
    ["apt", /\b(APT\d*|nation[- ]state|state[- ]sponsored|threat actor)\b/i],
    ["patch", /\b(patch(es|ed)?|security update|fixes)\b/i],
    ["vendor", /\b(withsecure|f-secure|palo alto|pan-os|globalprotect|cortex|prisma|proofpoint)\b/i],
  ],
  nba: [
    ["trade", /\b(trade[sd]?|trading|acquir(e|es|ed)|deal sends|swap)\b/i],
    ["injury", /\b(injur(y|ies|ed)|out (for|indefinitely)|sidelined|sprain|strain|torn|acl|mri|day-to-day|questionable|ruled out|surgery)\b/i],
    ["milestone", /\b(career[- ]high|record|franchise[- ]best|triple[- ]double|50[- ]point|40[- ]point|milestone|all-time)\b/i],
    ["signing", /\b(sign(s|ed|ing)?|extension|contract|waive[sd]?|buyout|free agen(t|cy))\b/i],
    ["streak", /\b(win(ning)? streak|losing streak|skid|straight (wins|losses)|consecutive)\b/i],
    ["rumor", /\b(rumor|reportedly|sources say|per sources|interest in|monitoring)\b/i],
  ],
};

function tagsFor(category: Category, text: string): string[] {
  return TAG_RULES[category].filter(([, re]) => re.test(text)).map(([t]) => t);
}

function stripHtml(s: unknown): string | null {
  if (typeof s !== "string" && typeof s !== "number") return null;
  const t = String(s)
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&#8217;/g, "'")
    .replace(/&#8216;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, "-")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return null;
  return t.length > 400 ? t.slice(0, 397) + "..." : t;
}

function toIso(d: unknown): string {
  const t = typeof d === "string" ? Date.parse(d) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : new Date().toISOString();
}

function textOf(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "object" && "#text" in (v as Record<string, unknown>)) {
    return String((v as Record<string, unknown>)["#text"]);
  }
  return "";
}

function imageFrom(it: Record<string, unknown>): string | null {
  const media = (it["media:content"] ?? it["media:thumbnail"]) as unknown;
  const pick = (m: unknown): string | null => {
    if (!m) return null;
    if (Array.isArray(m)) return pick(m[0]);
    const u = (m as Record<string, unknown>)["@_url"];
    return typeof u === "string" ? u : null;
  };
  const fromMedia = pick(media);
  if (fromMedia) return fromMedia;
  const enc = it["enclosure"] as Record<string, unknown> | undefined;
  if (enc && typeof enc["@_url"] === "string" && String(enc["@_type"] ?? "").startsWith("image")) {
    return enc["@_url"] as string;
  }
  return null;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

async function get(url: string, accept: string): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "news-trade-app/1.0 (personal reader)", Accept: `${accept}, */*;q=0.8` },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fromRss(feed: (typeof RSS_FEEDS)[number]): Promise<Item[]> {
  const res = await get(feed.url, "application/rss+xml, application/atom+xml, application/xml, text/xml");
  if (!res.ok) throw new Error(`${feed.source}: HTTP ${res.status}`);
  const doc = parser.parse(await res.text());
  let raw: Record<string, unknown>[] = [];
  if (doc?.rss?.channel?.item) raw = [].concat(doc.rss.channel.item);
  else if (doc?.feed?.entry) raw = [].concat(doc.feed.entry);
  else if (doc?.["rdf:RDF"]?.item) raw = [].concat(doc["rdf:RDF"].item);

  const out: Item[] = [];
  for (const it of raw.slice(0, 40)) {
    const title = stripHtml(textOf(it.title));
    let link = textOf(it.link);
    if (!link && it.link && typeof it.link === "object") {
      const links = ([] as Record<string, unknown>[]).concat(it.link as Record<string, unknown>);
      const alt = links.find((l) => !l["@_rel"] || l["@_rel"] === "alternate") ?? links[0];
      link = String(alt?.["@_href"] ?? "");
    }
    if (!title || !/^https?:\/\//.test(link)) continue;
    const summary = stripHtml(textOf(it.description) || textOf(it.summary) || textOf(it["content:encoded"]));
    out.push({
      category: feed.category,
      source: feed.source,
      title,
      url: link.trim(),
      summary,
      image_url: imageFrom(it),
      tags: tagsFor(feed.category, `${title} ${summary ?? ""}`),
      published_at: toIso(textOf(it.pubDate) || textOf(it.published) || textOf(it.updated) || textOf(it["dc:date"])),
    });
  }
  return out;
}

async function fromEspn(): Promise<Item[]> {
  const res = await get(ESPN_NBA_NEWS, "application/json");
  if (!res.ok) throw new Error(`ESPN: HTTP ${res.status}`);
  const j = await res.json();
  const out: Item[] = [];
  for (const a of j?.articles ?? []) {
    const url = a?.links?.web?.href;
    const title = stripHtml(a?.headline);
    if (!url || !title) continue;
    const summary = stripHtml(a?.description);
    out.push({
      category: "nba",
      source: "ESPN",
      title,
      url,
      summary,
      image_url: a?.images?.[0]?.url ?? null,
      tags: tagsFor("nba", `${title} ${summary ?? ""}`),
      published_at: toIso(a?.published),
    });
  }
  return out;
}

async function fromKev(): Promise<Item[]> {
  const res = await get(CISA_KEV, "application/json");
  if (!res.ok) throw new Error(`CISA KEV: HTTP ${res.status}`);
  const j = await res.json();
  const vulns = [...(j?.vulnerabilities ?? [])]
    .sort((a, b) => String(b.dateAdded).localeCompare(String(a.dateAdded)))
    .slice(0, 25);
  return vulns.map((v): Item => {
    const title = `${v.cveID}: ${v.vendorProject} ${v.product} — ${v.vulnerabilityName}`;
    const summary = stripHtml(
      `${v.shortDescription ?? ""} Action due ${v.dueDate}.` +
        (v.knownRansomwareCampaignUse === "Known" ? " Used in ransomware campaigns." : ""),
    );
    const tags = ["kev", "exploited", "cve", ...tagsFor("cyber", `${title} ${summary ?? ""}`)];
    if (v.knownRansomwareCampaignUse === "Known") tags.push("ransomware");
    return {
      category: "cyber",
      source: "CISA KEV",
      title: title.slice(0, 300),
      url: `https://nvd.nist.gov/vuln/detail/${v.cveID}`,
      summary,
      image_url: null,
      tags: [...new Set(tags)],
      // dateAdded is a date only; anchor it at 12:00 UTC so it sorts sensibly among articles
      published_at: new Date(`${v.dateAdded}T12:00:00Z`).toISOString(),
    };
  });
}

Deno.serve(async () => {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const jobs: [string, Promise<Item[]>][] = [
    ...RSS_FEEDS.map((f) => [f.source, fromRss(f)] as [string, Promise<Item[]>]),
    ["ESPN", fromEspn()],
    ["CISA KEV", fromKev()],
  ];
  const results = await Promise.allSettled(jobs.map(([, p]) => p));

  const report: Record<string, string | number> = {};
  const seen = new Set<string>();
  const rows: Item[] = [];
  results.forEach((r, i) => {
    const name = jobs[i][0];
    if (r.status === "fulfilled") {
      report[name] = r.value.length;
      for (const it of r.value) {
        if (seen.has(it.url)) continue;
        seen.add(it.url);
        rows.push({ ...it, tags: [...new Set(it.tags)] });
      }
    } else {
      report[name] = `error: ${String(r.reason).slice(0, 120)}`;
    }
  });

  let inserted = 0;
  if (rows.length) {
    const { data, error } = await supabase
      .from("news_items")
      .upsert(rows, { onConflict: "url", ignoreDuplicates: true })
      .select("id");
    if (error) {
      return new Response(JSON.stringify({ ok: false, error: error.message, report }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
    inserted = data?.length ?? 0;
  }

  return new Response(JSON.stringify({ ok: true, fetched: rows.length, inserted, report }), {
    headers: { "Content-Type": "application/json" },
  });
});
