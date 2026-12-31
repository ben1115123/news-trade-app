// supabase/functions/bot-push/index.ts
//
// Phone notifications for the Bot screen. Actions (POST JSON { action }):
//   vapid  (anyone)             → { publicKey } for pushManager.subscribe
//   test   (a signed-in user)   → sends that person a test notification on each of their devices
//   alert  (the DB trigger)     → { id }: one new bot_alerts row; push it if it's worth a buzz
//
// Keys: VAPID pair + the trigger's token live in public.push_config (service role only), generated
// here on first use. The trigger presents the token in `x-hook-token`.
//
// What buzzes (Ben, 2026-12-17/18):
//   always (even in quiet hours): red alerts — severity crit (bot.error, price stall, host.container_down …)
//                                 plus pusher.stale / pusher.recovered (server silent / back, from pg_cron)
//   per device setting:           trades (opened/closed), the 07:00 KL daily summary, "back to normal"
//   never:                        warnings, calendar notices, watchdog tests
// Quiet hours (optional, per device): 23:00–07:00 KL.

import { b64url, generateVapidKeys, sendPush, type Subscription, type VapidKeys } from './webpush.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const PUBLIC_KEY_ENV = Deno.env.get('SUPABASE_ANON_KEY')!
const ADMIN_KEY_ENV = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const SUBJECT = 'https://news-trade-app.vercel.app'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: ADMIN_KEY_ENV, Authorization: `Bearer ${ADMIN_KEY_ENV}`, 'Content-Type': 'application/json', ...((init.headers as Record<string, string>) || {}) },
  })
}
async function rows<T>(path: string): Promise<T[]> {
  const res = await rest(path)
  if (!res.ok) throw new Error(`${path.split('?')[0]} read failed: ${res.status} ${await res.text()}`)
  return res.json()
}
async function currentUser(req: Request): Promise<string | null> {
  const auth = req.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return null
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey: PUBLIC_KEY_ENV } })
  if (!res.ok) return null
  return (await res.json())?.id ?? null
}

// ── Config ──────────────────────────────────────────────────────────────
type Config = { vapid: VapidKeys; hookToken: string }
let cached: Config | null = null
async function config(): Promise<Config> {
  if (cached) return cached
  const found = await rows<{ vapid_public: string; vapid_private_jwk: string; hook_token: string }>('push_config?id=eq.1&select=vapid_public,vapid_private_jwk,hook_token')
  if (found[0]) {
    cached = { vapid: { publicKey: found[0].vapid_public, privateJwk: JSON.parse(found[0].vapid_private_jwk) }, hookToken: found[0].hook_token }
    return cached
  }
  const vapid = await generateVapidKeys()
  const ins = await rest('push_config', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ id: 1, vapid_public: vapid.publicKey, vapid_private_jwk: JSON.stringify(vapid.privateJwk), hook_token: b64url(crypto.getRandomValues(new Uint8Array(32))) }),
  })
  if (!ins.ok) throw new Error(`push_config write failed: ${ins.status} ${await ins.text()}`)
  return config()
}

// ── Deciding ────────────────────────────────────────────────────────────
type Alert = { id: number; sent_at: string; kind: string; severity: string; title: string; body: string | null; type: string | null; fields: Record<string, unknown> | null; telegram_text: string | null }
type Prefs = { daily?: boolean; trades?: boolean; alerts?: boolean; quiet?: boolean }
type Push = { category: 'alerts' | 'trades' | 'daily'; urgent: boolean; title: string; body: string; tag: string }

const HEADING: Record<string, string> = {
  'bot.error': 'Bot error',
  'watchdog.price_stall': 'Price feed stalled',
  'watchdog.dropped_alert': 'Alert never delivered',
  'host.container_down': 'Bot container down',
  'host.duplicate_process': 'Duplicate bot process',
  'host.heartbeat_stale': 'Heartbeat stale',
  'pusher.stale': 'Server silent',
}
const cleanText = (t: string) => t.replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').replace(/^WATCHDOG (ALERT|info|cleared):\s*/i, '').trim()
function alertText(a: Alert) {
  const label = a.title.length <= 48 && !/[.;—–]|\s--\s/.test(a.title)
  return cleanText(a.body && label ? a.body : a.title)
}
const typeOf = (a: Alert) =>
  a.type ?? ({ trade_open: 'trade.opened', trade_close: 'trade.closed', error: 'bot.error', daily_summary: 'summary.daily', watchdog: 'watchdog.other' } as Record<string, string>)[a.kind] ?? 'other'
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN)
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const short = (s: string, n = 170) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

export function decide(a: Alert): Push | null {
  const t = typeOf(a)
  const f = a.fields ?? {}
  const cleared = /\bcleared\b/i.test(a.title) || /^✅/.test(a.telegram_text ?? '')
  if (t.endsWith('.test') || t === 'watchdog.calendar_info') return null

  if (t === 'summary.daily') {
    const lines = (a.telegram_text ?? a.body ?? '').split('\n').map((l) => l.trim())
    const check = /^CHECK:/i.test(lines[0] ?? '') ? lines[0].replace(/^CHECK:\s*/i, '') : null
    const v2 = lines.find((l) => /^v2 trades \d+\/\d+/.test(l))
    const day = lines.find((l) => /^FX day \d{4}-\d{2}-\d{2}:/.test(l))
    return {
      category: 'daily',
      urgent: false,
      title: check ? 'Daily summary · check' : 'Daily summary · all clear',
      body: short([check, day, v2?.replace(/\s*\(.*\)$/, '')].filter(Boolean).join('\n') || cleanText(a.title)),
      tag: `daily-${a.sent_at.slice(0, 10)}`,
    }
  }
  if (t === 'trade.opened' || t === 'trade.closed') {
    const side = (str(f.side) ?? '').toUpperCase().replace('LONG', 'BUY').replace('SHORT', 'SELL')
    const sym = str(f.instrument) ?? str(f.symbol) ?? (`${a.title} ${a.telegram_text ?? ''}`.match(/\b(?!OPENED\b|CLOSED\b|REJECT)(?:[A-Z]{6}|US\d{3})\b/)?.[0] ?? '')
    if (t === 'trade.opened') {
      const lvl = num(f.level), stop = num(f.stop), size = num(f.size)
      return {
        category: 'trades',
        urgent: false,
        title: `${[sym, side].filter(Boolean).join(' ') || 'Trade'} opened`,
        body: short(Number.isFinite(lvl) ? [`Fill ${lvl}`, Number.isFinite(stop) ? `stop ${stop}` : '', Number.isFinite(size) ? `${size} lots` : ''].filter(Boolean).join(' · ') : cleanText(a.telegram_text ?? a.title)),
        tag: `trade-${str(f.trade_id) ?? f.trade_id ?? a.id}`,
      }
    }
    const r = num(f.r)
    const reason = (str(f.reason) ?? '').toUpperCase()
    return {
      category: 'trades',
      urgent: false,
      title: `${[sym, side].filter(Boolean).join(' ') || 'Trade'} closed${Number.isFinite(r) ? ` ${r >= 0 ? '+' : ''}${r.toFixed(2)}R` : ''}`,
      body: short([reason === 'TIME' ? 'Time exit' : reason === 'STOP' ? 'Stop hit' : reason, Number.isFinite(num(f.level)) ? `close ${num(f.level)}` : '', Number.isFinite(num(f.pnl)) ? `P&L ${num(f.pnl) >= 0 ? '+' : ''}${num(f.pnl).toFixed(2)}` : ''].filter(Boolean).join(' · ') || cleanText(a.title)),
      tag: `trade-${str(f.trade_id) ?? f.trade_id ?? a.id}`,
    }
  }
  if (cleared && (t === 'watchdog.price_stall' || t.startsWith('host.'))) {
    const subject = a.title.match(/\b(?:stall|host):([A-Za-z0-9_.-]+)/)?.[1]
    return { category: 'alerts', urgent: false, title: `${subject ?? 'Feed'} back to normal`, body: short(alertText(a)), tag: `clear-${a.id}` }
  }
  // The all-clear for a "Server silent" alert always follows it, quiet hours included.
  if (t === 'pusher.recovered') {
    return { category: 'alerts', urgent: true, title: 'Server back to normal', body: short(alertText(a)), tag: `clear-${a.id}` }
  }
  if (a.severity === 'crit' && !cleared) {
    return { category: 'alerts', urgent: true, title: HEADING[t] ?? 'Bot alert', body: short(alertText(a)), tag: `alert-${a.id}` }
  }
  return null
}

/** "v2: " in front when the message says which strategy it is about; otherwise the title as it is. */
export function withStrategy(a: Pick<Alert, 'fields'>, title: string): string {
  const s = a.fields?.strategy
  return typeof s === 'string' && /^v\d+$/.test(s) ? `${s}: ${title}` : title
}

/** 23:00–07:00 Kuala Lumpur. */
export function quietNow(now = new Date()): boolean {
  const h = (now.getUTCHours() + 8) % 24
  return h >= 23 || h < 7
}

// ── Sending ─────────────────────────────────────────────────────────────
type Sub = Subscription & { id: string; user_id: string; prefs: Prefs }
async function deliver(subs: Sub[], message: Record<string, unknown>, cfg: Config) {
  let delivered = 0
  for (const sub of subs) {
    try {
      const r = await sendPush(sub, message, cfg.vapid, { subject: SUBJECT, ttl: 6 * 3600 })
      if (r.ok) {
        delivered++
        await rest(`push_subscriptions?id=eq.${sub.id}`, { method: 'PATCH', body: JSON.stringify({ last_sent_at: new Date().toISOString() }) })
      } else if (r.gone) {
        await rest(`push_subscriptions?id=eq.${sub.id}`, { method: 'DELETE' })
        console.log('[bot-push] removed a gone subscription', r.status)
      } else console.error('[bot-push] push refused', new URL(sub.endpoint).host, r.status, r.detail)
    } catch (e) {
      console.error('[bot-push] push failed', e)
    }
  }
  return { devices: subs.length, delivered }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  let body: { action?: string; id?: number } = {}
  try {
    body = await req.json()
  } catch {
    /* empty body: no action */
  }
  try {
    if (body.action === 'vapid') return json({ ok: true, publicKey: (await config()).vapid.publicKey })

    if (body.action === 'test') {
      const userId = await currentUser(req)
      if (!userId) return json({ ok: false, error: 'sign in required' }, 401)
      const cfg = await config()
      const subs = await rows<Sub>(`push_subscriptions?user_id=eq.${userId}&select=id,user_id,endpoint,p256dh,auth,prefs`)
      const r = await deliver(subs, { title: 'Pulse notifications are on', body: 'Trades, the 07:00 daily summary and red alerts will arrive here.', url: '/#/bot', tag: 'test' }, cfg)
      return json({ ok: r.delivered > 0, ...r })
    }

    if (body.action === 'alert') {
      const cfg = await config()
      if (req.headers.get('x-hook-token') !== cfg.hookToken) return json({ ok: false, error: 'not allowed' }, 403)
      const id = Number(body.id)
      if (!Number.isInteger(id)) return json({ ok: false, error: 'bad id' }, 400)
      const [a] = await rows<Alert>(`bot_alerts?id=eq.${id}&select=id,sent_at,kind,severity,title,body,type,fields,telegram_text`)
      if (!a) return json({ ok: false, error: 'no such alert' }, 404)
      const p = decide(a)
      if (!p) return json({ ok: true, pushed: false, reason: 'not a notification type' })
      const quiet = quietNow()
      const subs = (await rows<Sub>('push_subscriptions?select=id,user_id,endpoint,p256dh,auth,prefs')).filter((s) => {
        const prefs = s.prefs ?? {}
        if (prefs[p.category] === false) return false
        if (!p.urgent && prefs.quiet && quiet) return false
        return true
      })
      const r = await deliver(subs, { title: withStrategy(a, p.title), body: p.body, url: '/#/bot', tag: p.tag }, cfg)
      console.log('[bot-push]', a.id, p.category, p.urgent ? 'urgent' : '', JSON.stringify(r))
      return json({ ok: true, pushed: r.delivered > 0, ...r })
    }

    return json({ ok: false, error: `unknown action ${body.action}` }, 400)
  } catch (e) {
    console.error('[bot-push]', e)
    return json({ ok: false, error: String((e as Error)?.message || e) }, 500)
  }
})
