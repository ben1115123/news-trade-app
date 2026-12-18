/* Phone notifications on this device (Phase B). iPhone allows web push only for the app added to
   the Home Screen (iOS 16.4+), and asks permission once, from a tap. One push_subscriptions row per
   device; its prefs say what this device gets. Only allowlisted accounts can subscribe (RLS). */
import { supabase } from '../supabase'

export type PushPrefs = { daily: boolean; trades: boolean; alerts: boolean; quiet: boolean }
export const DEFAULT_PREFS: PushPrefs = { daily: true, trades: true, alerts: true, quiet: false }

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export type Support = 'ok' | 'needs-homescreen' | 'unsupported' | 'denied'
export function pushSupport(): Support {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return ios && !isStandalone() ? 'needs-homescreen' : 'unsupported'
  if (ios && !isStandalone()) return 'needs-homescreen'
  if (Notification.permission === 'denied') return 'denied'
  return 'ok'
}

const keyBytes = (b64: string) => {
  const pad = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)
  return Uint8Array.from(atob(pad), (c) => c.charCodeAt(0))
}
const b64 = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

async function currentSub() {
  const reg = await navigator.serviceWorker.ready
  return { reg, sub: await reg.pushManager.getSubscription() }
}

/** This device's saved settings, or null when it isn't subscribed for this account. */
export async function thisDevice(): Promise<PushPrefs | null> {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return null
  // getRegistration resolves at once (undefined when no service worker yet), unlike .ready
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (!sub) return null
  const { data, error } = await supabase.from('push_subscriptions').select('prefs').eq('endpoint', sub.endpoint).maybeSingle()
  if (error) throw error
  return data ? { ...DEFAULT_PREFS, ...(data.prefs as Partial<PushPrefs>) } : null
}

/** Asks permission (must run from a tap), subscribes, and saves the subscription. */
export async function subscribe(prefs: PushPrefs = DEFAULT_PREFS): Promise<void> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw Object.assign(new Error(`Notifications were ${permission === 'denied' ? 'blocked' : 'not allowed'}`), { code: 'denied' })

  const { data, error } = await supabase.functions.invoke('bot-push', { body: { action: 'vapid' } })
  if (error || !data?.publicKey) throw new Error('Could not get the notification key')

  let { reg, sub } = await currentSub()
  const oldKey = sub?.options?.applicationServerKey
  if (sub && oldKey && b64(oldKey) !== data.publicKey) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(data.publicKey) })
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const { error: saveErr } = await supabase
    .from('push_subscriptions')
    .upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, prefs }, { onConflict: 'user_id,endpoint' })
  if (saveErr) throw saveErr
}

export async function savePrefs(prefs: PushPrefs): Promise<void> {
  const { sub } = await currentSub()
  if (!sub) throw new Error('This phone is not subscribed')
  const { error } = await supabase.from('push_subscriptions').update({ prefs }).eq('endpoint', sub.endpoint)
  if (error) throw error
}

/** Stops notifications on this phone for this account. */
export async function unsubscribe(): Promise<void> {
  const { sub } = await currentSub()
  if (!sub) return
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  if (error) throw error
  await sub.unsubscribe().catch(() => {})
}

export async function sendTest(): Promise<{ ok: boolean; delivered: number; devices: number }> {
  const { data, error } = await supabase.functions.invoke('bot-push', { body: { action: 'test' } })
  if (error) throw error
  return data
}
