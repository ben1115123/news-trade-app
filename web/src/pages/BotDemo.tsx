import { useMemo } from 'react'
import { Flask } from '@phosphor-icons/react/dist/csr/Flask'
import { Pulse } from '@phosphor-icons/react/dist/csr/Pulse'
import { useNow } from '../lib/useNow'
import { demoData } from '../lib/botDemo'
import { Loaded } from './BotStatus'

/** #/bot/demo — the real Bot screen on made-up data, so the layout can be judged before the server sends anything. */
export default function BotDemo() {
  const now = useNow(15_000)
  const { status, alerts } = useMemo(() => demoData(), [])
  return (
    <>
      <header className="cy-head">
        <span className="bot-mark" aria-hidden="true">
          <Pulse size={26} weight="bold" />
        </span>
        <div style={{ flex: 1 }}>
          <h1>Bot</h1>
          <div className="sub" style={{ margin: 0 }}>Sample data · not your bot</div>
        </div>
        <a className="link" href="#/bot">
          Exit sample
        </a>
      </header>
      <div className="demo-banner">
        <Flask size={18} weight="duotone" />
        <span>Made-up data showing every message type and three strategies. Tap the strategies and the messages.</span>
      </div>
      <Loaded p={status.payload} status={status} alerts={alerts} now={now} demo />
    </>
  )
}
