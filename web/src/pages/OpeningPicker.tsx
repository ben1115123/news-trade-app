import { useState } from 'react'
import { motion } from 'motion/react'
import { OPENING_STYLES, openingStyle, setOpeningStyle, type OpeningStyle } from '../lib/opening'
import { press, tick } from '../components/motion'

/** Hidden page (#/openings): play each opening style and pick the one the app uses. */
export default function OpeningPicker() {
  const [current, setCurrent] = useState<OpeningStyle>(openingStyle())
  const play = (s: OpeningStyle) => window.dispatchEvent(new CustomEvent('pulse:opening', { detail: s }))
  return (
    <>
      <header className="page-head">
        <h1>Opening</h1>
        <p className="sub">Play each style, then pick the one Pulse opens with.</p>
      </header>
      <div className="op-pick">
        {OPENING_STYLES.map((o, i) => (
          <motion.div key={o.id} className={'glass op-pick-card' + (current === o.id ? ' op-pick-card--on' : '')} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <div className="op-pick-top">
              <span className="op-pick-n">{i + 1}</span>
              <div style={{ flex: 1 }}>
                <div className="op-pick-name">
                  {o.name}
                  {current === o.id && <span className="op-pick-badge">In use</span>}
                </div>
                <div className="op-pick-idea">{o.idea}</div>
              </div>
            </div>
            <div className="op-pick-actions">
              <motion.button className="btn btn--ghost" onClick={() => play(o.id)} {...press}>
                Play
              </motion.button>
              <motion.button
                className="btn"
                disabled={current === o.id}
                onClick={() => {
                  tick()
                  setOpeningStyle(o.id)
                  setCurrent(o.id)
                }}
                {...press}
              >
                {current === o.id ? 'Chosen' : 'Use this'}
              </motion.button>
            </div>
          </motion.div>
        ))}
      </div>
    </>
  )
}
