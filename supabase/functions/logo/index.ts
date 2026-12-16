// GET /functions/v1/logo?domain=paloaltonetworks.com
// Returns the best-quality icon a company publishes for itself (home-screen icon / web app manifest
// icon), falling back to Google's favicon services. Resolved once per domain, then served from the
// public `logos` storage bucket. Only domains on the app's own list are accepted, so this can't be
// used to make the server fetch arbitrary sites.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const VERSION = "v1"; // bump to re-resolve every logo
const ALLOWED = new Set([
  "adobe.com", "allstate.com", "amazon.com", "apache.org", "apple.com", "atlassian.com", "att.com",
  "barnesandnoble.com", "bleepingcomputer.com", "broadcom.com", "cbssports.com", "checkpoint.com", "cisa.gov",
  "cisco.com", "citrix.com", "cloudflare.com", "connectwise.com", "crowdstrike.com", "deloitte.com", "dlink.com",
  "docker.com", "eset.com", "espn.com", "f5.com", "fortinet.com", "github.com", "gitlab.com", "hikvision.com",
  "ivanti.com", "juniper.net", "kaspersky.com", "krebsonsecurity.com", "meta.com", "metlife.com", "microsoft.com",
  "mozilla.org", "npmjs.com", "nvidia.com", "okta.com", "onlyoffice.com", "openai.com", "oracle.com",
  "paloaltonetworks.com", "progress.com", "proofpoint.com", "pypi.org", "python.org", "qnap.com", "radnet.com",
  "redsys.es", "salesforce.com", "samsung.com", "sap.com", "securityweek.com", "sentinelone.com", "slack.com",
  "snowflake.com", "solarwinds.com", "sonicwall.com", "sophos.com", "sports.yahoo.com", "synology.com",
  "t-mobile.com", "telegram.org", "thehackernews.com", "ticketmaster.com", "tp-link.com", "trendmicro.com",
  "ui.com", "veeam.com", "verizon.com", "whatsapp.com", "withsecure.com", "woolworths.com.au", "wordpress.org",
  "zoom.us", "zyxel.com",
]);

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const CORS = { "Access-Control-Allow-Origin": "*" };

async function get(url: string, ms = 4000): Promise<Response | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": UA, Accept: "*/*" } });
    return r.ok ? r : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

type Cand = { url: string; claimed: number; from: string };
type Img = { bytes: Uint8Array; type: string; size: number; from: string; url: string };

// Measured pixel size of PNG / ICO / GIF; SVG counts as large; anything else unknown (64).
function measure(b: Uint8Array, type: string): number {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const v = new DataView(b.buffer, b.byteOffset);
    return Math.min(v.getUint32(16), v.getUint32(20));
  }
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) {
    const n = b[4] | (b[5] << 8);
    let best = 0;
    for (let i = 0; i < n && 6 + i * 16 + 1 < b.length; i++) best = Math.max(best, b[6 + i * 16] || 256);
    return best;
  }
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return Math.min(b[6] | (b[7] << 8), b[8] | (b[9] << 8));
  if (type.includes("svg") || new TextDecoder().decode(b.slice(0, 200)).includes("<svg")) return 300;
  return 64;
}

function sizesOf(s: string | undefined, dflt: number) {
  if (!s) return dflt;
  const nums = [...s.matchAll(/(\d+)x(\d+)/gi)].map((m) => Math.min(+m[1], +m[2]));
  return nums.length ? Math.max(...nums) : s.toLowerCase() === "any" ? 300 : dflt;
}

const attr = (tag: string, name: string) =>
  tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((x) => x !== undefined);

async function siteCandidates(domain: string): Promise<Cand[]> {
  const out: Cand[] = [];
  for (const home of [`https://${domain}/`, `https://www.${domain}/`]) {
    const r = await get(home, 5000);
    if (!r) continue;
    const base = r.url;
    const html = (await r.text()).slice(0, 400_000);
    const head = html.split(/<\/head>/i)[0];
    for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
      const rel = (attr(tag, "rel") ?? "").toLowerCase();
      const href = attr(tag, "href");
      if (!href) continue;
      const abs = new URL(href.replace(/&amp;/g, "&"), base).toString();
      if (rel.includes("apple-touch-icon")) out.push({ url: abs, claimed: sizesOf(attr(tag, "sizes"), 180), from: "apple-touch-icon" });
      else if (rel.split(/\s+/).includes("icon")) {
        const svg = /\.svg(\?|$)/i.test(abs) || (attr(tag, "type") ?? "").includes("svg");
        // SVG favicons often switch colour with the OS theme; rank them below large PNGs.
        out.push({ url: abs, claimed: svg ? 150 : sizesOf(attr(tag, "sizes"), 32), from: svg ? "svg icon" : "icon" });
      } else if (rel === "manifest") {
        const m = await get(abs, 3000);
        try {
          const j = m ? await m.json() : null;
          for (const ic of j?.icons ?? []) {
            if (!ic?.src || String(ic.purpose ?? "").includes("monochrome")) continue;
            out.push({ url: new URL(ic.src, abs).toString(), claimed: sizesOf(ic.sizes, 192), from: "manifest" });
          }
        } catch { /* not JSON */ }
      }
    }
    out.push({ url: new URL("/apple-touch-icon.png", base).toString(), claimed: 180, from: "apple-touch-icon (default path)" });
    break;
  }
  return out;
}

async function resolve(domain: string): Promise<Img | null> {
  const cands = (await siteCandidates(domain)).sort((a, b) => b.claimed - a.claimed);
  cands.push(
    { url: `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${domain}&size=256`, claimed: 128, from: "google faviconV2" },
    { url: `https://www.google.com/s2/favicons?domain=${domain}&sz=256`, claimed: 64, from: "google s2" },
  );
  let best: Img | null = null;
  const seen = new Set<string>();
  for (const c of cands.slice(0, 8)) {
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    const r = await get(c.url, 4000);
    if (!r) continue;
    const type = (r.headers.get("content-type") ?? "").split(";")[0].trim();
    if (type.startsWith("text/html")) continue;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length < 100 || bytes.length > 500_000) continue;
    const size = measure(bytes, type);
    const img = { bytes, type: type.startsWith("image/") ? type : "image/png", size, from: c.from, url: c.url };
    if (!best || size > best.size) best = img;
    if (size >= 152) break; // good enough for a 48-56 px tile at 3x
  }
  return best;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: { ...CORS, "Access-Control-Allow-Methods": "GET" } });
  const domain = (new URL(req.url).searchParams.get("domain") ?? "").toLowerCase().trim();
  if (!ALLOWED.has(domain)) return new Response("unknown domain", { status: 404, headers: CORS });

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const key = `${VERSION}/${domain}`;
  const cached = await supabase.storage.from("logos").download(key);
  if (cached.data) {
    return new Response(cached.data, {
      headers: { ...CORS, "Content-Type": cached.data.type || "image/png", "Cache-Control": "public, max-age=604800, immutable", "X-Logo": "cache" },
    });
  }

  const img = await resolve(domain);
  if (!img) return new Response("no icon", { status: 404, headers: CORS });
  await supabase.storage.from("logos").upload(key, img.bytes, { contentType: img.type, upsert: true });
  return new Response(img.bytes, {
    headers: {
      ...CORS,
      "Content-Type": img.type,
      "Cache-Control": "public, max-age=604800, immutable",
      "X-Logo": `${img.from} ${img.size}px`,
    },
  });
});
