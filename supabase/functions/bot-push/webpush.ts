// supabase/functions/bot-push/webpush.ts  (from DayLog send-nudges, unchanged)
//
// Web Push with nothing but WebCrypto, so it runs the same in Deno (the Edge
// Function) and Node (the tests):
//   - VAPID (RFC 8292): an ES256 JWT naming the push service, signed with
//     DayLog's key, sent as `Authorization: vapid t=…, k=…`.
//   - Message encryption (RFC 8291, aes128gcm per RFC 8188): ECDH between a
//     fresh key and the browser's p256dh key, HKDF with the browser's auth
//     secret, AES-128-GCM over the payload.
// Apple's push service (web.push.apple.com) is what the iPhone homescreen app
// subscribes to; it speaks exactly this.

const enc = new TextEncoder()
/* Byte arrays over a plain ArrayBuffer — what WebCrypto and fetch accept. */
type Bytes = Uint8Array<ArrayBuffer>

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let s = ''
  for (const b of u) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export function unb64url(s: string): Bytes {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  return Uint8Array.from(atob(pad), c => c.charCodeAt(0))
}
function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

// ── VAPID keys ──────────────────────────────────────────────────────────
export type VapidKeys = { publicKey: string; privateJwk: JsonWebKey }

/** A new P-256 key pair: the public half as the browser wants it (raw, b64url). */
export async function generateVapidKeys(): Promise<VapidKeys> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey)
  return { publicKey: b64url(raw), privateJwk }
}

async function vapidJwt(endpoint: string, subject: string, privateJwk: JsonWebKey, now = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64url(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })))
  const key = await crypto.subtle.importKey('jwk', { ...privateJwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  // WebCrypto's ECDSA signature is already r‖s (64 bytes), which is what JWS wants.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`) as Bytes)
  return `${header}.${claims}.${b64url(sig)}`
}

// ── Payload encryption ─────────────────────────────────────────────────
async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/**
 * The aes128gcm body for one push message. `salt` and `senderKeys` are
 * parameters only so the tests can pin them; normally both are fresh.
 */
export async function encryptPayload(
  payload: Bytes,
  { p256dh, auth }: { p256dh: string; auth: string },
  { salt = crypto.getRandomValues(new Uint8Array(16)), senderKeys }: { salt?: Bytes; senderKeys?: CryptoKeyPair } = {},
): Promise<Bytes> {
  const uaPublic = unb64url(p256dh)
  const authSecret = unb64url(auth)
  const as = senderKeys ?? await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256))

  // RFC 8291 §3.4
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic)
  const ikm = await hkdf(authSecret, shared, keyInfo, 32)
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0') as Bytes, 16)
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0') as Bytes, 12)

  // One record: payload, then the 0x02 "last record" delimiter, no padding.
  const plain = concat(payload, new Uint8Array([2]))
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain))

  // RFC 8188 §2.1 header: salt(16) ‖ rs(4, big-endian) ‖ idlen(1) ‖ keyid(65)
  const rs = new Uint8Array([0, 0, 0x10, 0])          // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher)
}

// ── Sending ─────────────────────────────────────────────────────────────
export type Subscription = { endpoint: string; p256dh: string; auth: string }
export type SendResult = { ok: boolean; status: number; gone: boolean; detail?: string }

export async function sendPush(
  sub: Subscription,
  message: Record<string, unknown>,
  vapid: VapidKeys,
  { subject, ttl = 24 * 3600, fetchImpl = fetch }: { subject: string; ttl?: number; fetchImpl?: typeof fetch },
): Promise<SendResult> {
  const body = await encryptPayload(enc.encode(JSON.stringify(message)) as Bytes, sub)
  const jwt = await vapidJwt(sub.endpoint, subject, vapid.privateJwk)
  const res = await fetchImpl(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: 'normal',
    },
    body,
  })
  // 404/410: the subscription is gone (app removed, permission revoked) — forget it.
  const gone = res.status === 404 || res.status === 410
  const detail = res.ok ? undefined : (await res.text().catch(() => '')).slice(0, 300)
  return { ok: res.ok, status: res.status, gone, detail }
}
