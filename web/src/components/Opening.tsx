import { useEffect, useRef } from 'react'
import { animate } from 'motion'
import { markOpeningPlayed } from '../lib/opening'

/**
 * "Court Pulse" opening (cold start only, after DayLog's Wallet opening).
 * The half-court lines draw themselves; a ball dribbles along the centre line and its bounces
 * trace the pulse; the teal tile fills in behind to complete the Pulse logo, which glides into
 * the Pulse button on Home while the app shows through. Overlay: the app loads underneath.
 * Tap to skip; a 4 s failsafe always ends it. Original artwork (no league or team marks).
 */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const PULSE_PATH = 'M60 268H170L200 196L246 340L292 150L322 268H452'

export default function Opening({ onDone }: { onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const done = useRef(false)
  const finish = () => {
    if (done.current) return
    done.current = true
    onDone()
  }

  useEffect(() => {
    markOpeningPlayed()
    const el = root.current!
    const $ = <T extends Element = HTMLElement>(s: string) => el.querySelector(s) as T
    const $$ = <T extends Element = SVGPathElement>(s: string) => [...el.querySelectorAll(s)] as T[]
    let cancelled = false
    const draw = (p: SVGGeometryElement, ms: number, delay = 0) =>
      p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: ms, delay, easing: 'cubic-bezier(0.4,0,0.2,1)', fill: 'forwards' })

    ;(async () => {
      animate($('.op-aurora'), { opacity: [0, 0.9], scale: [0.7, 1] }, { duration: 0.5, ease: [0.2, 0.8, 0.2, 1] })
      // 1. Court lines draw themselves
      $$<SVGGeometryElement>('.op-line').forEach((p, i) => draw(p, 420, i * 90))
      await wait(520)
      if (cancelled) return

      // 2. A ball dribbles along the centre line; its path is the pulse, drawn behind it
      const guide = $<SVGPathElement>('.op-guide')
      const len = guide.getTotalLength()
      const ball = $<SVGGElement>('.op-ball')
      const trail = $$('.op-pulse')
      animate(ball, { opacity: [0, 1] }, { duration: 0.12 })
      await animate(0, 1, {
        duration: 0.95,
        ease: [0.45, 0.05, 0.55, 0.95],
        onUpdate: (t) => {
          const pt = guide.getPointAtLength(t * len)
          ball.setAttribute('transform', `translate(${pt.x} ${pt.y}) rotate(${t * 540})`)
          trail.forEach((p) => (p.style.strokeDashoffset = String(1 - t)))
        },
      })
      if (cancelled) return

      // 3. The ball settles into the end dot; the tile fills in; the pulse glows
      animate(ball, { opacity: 0, scale: 0.3 }, { duration: 0.2 })
      animate($('.op-tile'), { opacity: [0, 1] }, { duration: 0.35, ease: 'easeOut' })
      animate($('.op-glow'), { opacity: [0, 0.75] }, { duration: 0.4 })
      animate($('.op-logo'), { scale: [1, 1.06, 1] }, { type: 'spring', stiffness: 380, damping: 18 })
      await wait(560)
      if (cancelled) return

      // 4. Glide into the Pulse button on Home if it's on screen; otherwise fade
      const brand = document.querySelector('.home-brand')?.getBoundingClientRect()
      const logo = $('.op-logo')
      const m = logo.getBoundingClientRect()
      if (brand && brand.width > 0 && brand.top >= 0) {
        const dx = brand.left + brand.width / 2 - (m.left + m.width / 2)
        const dy = brand.top + brand.height / 2 - (m.top + m.height / 2)
        animate(logo, { x: dx, y: dy, scale: brand.width / m.width }, { type: 'spring', stiffness: 300, damping: 30 })
      } else {
        animate(logo, { opacity: 0 }, { duration: 0.3 })
      }
      animate($('.op-ground'), { opacity: 0 }, { duration: 0.36, delay: 0.05 })
      animate($('.op-aurora'), { opacity: 0 }, { duration: 0.4 })
      await wait(460)
      finish()
    })().catch((err) => {
      console.error('[pulse] opening failed:', err)
      finish()
    })

    const failsafe = setTimeout(finish, 4000) // never trap the app behind the opening
    return () => {
      cancelled = true
      clearTimeout(failsafe)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="opening" ref={root} onClick={finish} aria-hidden="true">
      <div className="op-ground" />
      <div className="op-aurora" />
      <div className="op-logo">
        <svg viewBox="0 0 512 512" width="240" height="240">
          <defs>
            <linearGradient id="opBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#0E7490" />
              <stop offset="0.55" stopColor="#0B3B5C" />
              <stop offset="1" stopColor="#0A1022" />
            </linearGradient>
            <filter id="opBlur" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="9" />
            </filter>
            <radialGradient id="opBall" cx="0.36" cy="0.3" r="0.8">
              <stop offset="0" stopColor="#FDBA74" />
              <stop offset="0.5" stopColor="#F97316" />
              <stop offset="1" stopColor="#9A3412" />
            </radialGradient>
          </defs>
          <rect className="op-tile" width="512" height="512" rx="114" fill="url(#opBg)" opacity="0" />
          <g fill="none" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="8">
            <path className="op-line" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d="M60 60H452V452H60Z" />
            <circle className="op-line" pathLength={1} strokeDasharray="1" strokeDashoffset="1" cx="256" cy="268" r="92" />
            <path className="op-line" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d="M160 452V350a96 96 0 0 1 192 0V452" />
          </g>
          <path className="op-guide" d={PULSE_PATH} fill="none" stroke="none" />
          <path className="op-pulse op-glow" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d={PULSE_PATH} fill="none" stroke="#67E8F9" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" filter="url(#opBlur)" opacity="0" />
          <path className="op-pulse" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d={PULSE_PATH} fill="none" stroke="#FFFFFF" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
          <g className="op-ball" transform="translate(60 268)" opacity="0">
            <circle r="30" fill="url(#opBall)" />
            <g fill="none" stroke="#3B1306" strokeOpacity="0.6" strokeWidth="3.5" strokeLinecap="round">
              <path d="M0-30V30" />
              <path d="M-30 0H30" />
              <path d="M-19-23c9 8 9 38 0 46" />
              <path d="M19-23c-9 8-9 38 0 46" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  )
}
