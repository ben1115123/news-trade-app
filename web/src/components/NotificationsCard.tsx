import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { BellRinging } from '@phosphor-icons/react/dist/csr/BellRinging'
import { BellSlash } from '@phosphor-icons/react/dist/csr/BellSlash'
import { DEFAULT_PREFS, pushSupport, savePrefs, sendTest, subscribe, thisDevice, unsubscribe, type PushPrefs } from '../lib/push'
import { press, tick } from './motion'

const ROWS: { key: keyof PushPrefs; label: string; note: string }[] = [
  { key: 'alerts', label: 'Red alerts', note: 'Bot errors, price feed stalls, container down. Always come through, even in quiet hours' },
  { key: 'trades', label: 'Trades', note: 'Opened and closed, with R' },
  { key: 'daily', label: 'Daily summary', note: '07:00 KL' },
  { key: 'quiet', label: 'Quiet hours', note: '23:00–07:00 KL: only red alerts. The time exit lands at 00:00' },
]

/** "Notifications on this phone": turn on, choose what buzzes, send a test. */
export default function NotificationsCard() {
  const support = pushSupport()
  const [prefs, setPrefs] = useState<PushPrefs | null | undefined>(undefined) // undefined = loading, null = off
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    thisDevice()
      .then(setPrefs)
      .catch(() => setPrefs(null))
  }, [])

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
    } catch (e) {
      setMsg({ kind: 'err', text: (e as Error).message || String(e) })
    } finally {
      setBusy(false)
    }
  }

  const turnOn = () =>
    run(async () => {
      await subscribe(DEFAULT_PREFS)
      setPrefs(DEFAULT_PREFS)
      const r = await sendTest()
      setMsg(r.delivered > 0 ? { kind: 'ok', text: 'On. A test notification is on its way.' } : { kind: 'err', text: 'Saved, but the test did not arrive. Try “Send a test”.' })
    })
  const toggle = (k: keyof PushPrefs) =>
    run(async () => {
      if (!prefs) return
      tick()
      const next = { ...prefs, [k]: !prefs[k] }
      setPrefs(next)
      try {
        await savePrefs(next)
      } catch (e) {
        setPrefs(prefs)
        throw e
      }
    })
  const test = () =>
    run(async () => {
      const r = await sendTest()
      setMsg(r.delivered > 0 ? { kind: 'ok', text: `Sent to ${r.delivered} device${r.delivered > 1 ? 's' : ''}.` } : { kind: 'err', text: 'Nothing was delivered. Turn notifications off and on again.' })
    })
  const turnOff = () =>
    run(async () => {
      await unsubscribe()
      setPrefs(null)
      setMsg({ kind: 'ok', text: 'Off on this phone. Telegram is unaffected.' })
    })

  return (
    <section className="section">
      <div className="sec-head">
        <h2 className="h2">Notifications on this phone</h2>
        {prefs && <span className="sec-note">On</span>}
      </div>
      <div className="glass bot-card notif">
        {support === 'needs-homescreen' ? (
          <p className="sub" style={{ margin: 0 }}>
            iPhone only sends notifications to apps on the Home Screen. In Safari tap <b>Share → Add to Home Screen</b>, open Pulse from there, and come back here.
          </p>
        ) : support === 'unsupported' ? (
          <p className="sub" style={{ margin: 0 }}>This browser can't receive notifications. Use Pulse from the Home Screen on your iPhone.</p>
        ) : support === 'denied' ? (
          <p className="sub" style={{ margin: 0 }}>
            Notifications are blocked for Pulse. Turn them on in <b>Settings → Notifications → Pulse</b>, then reopen the app.
          </p>
        ) : prefs === undefined ? (
          <p className="sub" style={{ margin: 0 }}>Checking…</p>
        ) : prefs === null ? (
          <>
            <div className="notif-off">
              <BellSlash size={26} weight="duotone" />
              <p>Get trades, the 07:00 daily summary and red alerts on this phone. Telegram keeps working as it does now.</p>
            </div>
            <motion.button className="btn btn--wide" onClick={turnOn} disabled={busy} {...press}>
              <BellRinging size={18} weight="bold" /> {busy ? 'Turning on…' : 'Turn on notifications'}
            </motion.button>
          </>
        ) : (
          <>
            {ROWS.map((r) => (
              <div key={r.key} className="notif-row">
                <span>
                  <b>{r.label}</b>
                  <em>{r.note}</em>
                </span>
                <button role="switch" aria-checked={prefs[r.key]} aria-label={r.label} className={'switch' + (prefs[r.key] ? ' on' : '')} onClick={() => toggle(r.key)} disabled={busy}>
                  <span />
                </button>
              </div>
            ))}
            <div className="notif-actions">
              <motion.button className="btn btn--ghost" onClick={test} disabled={busy} {...press}>
                Send a test
              </motion.button>
              <button className="link" onClick={turnOff} disabled={busy}>
                Turn off on this phone
              </button>
            </div>
          </>
        )}
        {msg && <div className={'banner ' + (msg.kind === 'ok' ? 'banner--ok' : 'banner--crit')}>{msg.text}</div>}
      </div>
    </section>
  )
}
