import { useEffect, useRef } from 'react'
import { animate } from 'motion'
import { markOpeningPlayed } from '../lib/opening'

/**
 * The "Swish" opening (cold start only, after DayLog's Wallet opening).
 * A ball drops onto a glowing court line, bounces, rises and drops through the hoop; the net
 * swishes; the ball becomes the Pulse mark, whose pulse line draws itself; the mark glides into
 * the Pulse button on Home while the app shows through. It is an overlay: the app renders and
 * loads underneath, so the opening never delays data. Tap to skip; a 4 s failsafe always ends it.
 * All artwork is original (no league or team marks).
 */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const SPRING = { type: 'spring' as const, stiffness: 380, damping: 30 }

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
    const $ = (s: string) => el.querySelector(s) as HTMLElement
    let cancelled = false

    ;(async () => {
      // Stage: aurora, court line, hoop
      animate($('.op-aurora'), { opacity: [0, 0.9], scale: [0.7, 1] }, { duration: 0.5, ease: [0.2, 0.8, 0.2, 1] })
      animate($('.op-court'), { scaleX: [0, 1], opacity: [0, 1] }, { duration: 0.35, ease: [0.2, 0.8, 0.2, 1] })
      animate($('.op-hoop'), { opacity: [0, 1], y: [-14, 0] }, { duration: 0.35, delay: 0.08 })

      const ball = $('.op-ball')
      const spin = $('.op-ball-in')
      // Drop to the left of the hoop (gravity) -> squash -> one bounce
      animate(spin, { rotate: [0, 220] }, { duration: 0.95, ease: 'linear' })
      await animate(ball, { x: [-92, -92], y: [-150, 300] }, { duration: 0.34, ease: [0.55, 0, 1, 0.45] })
      if (cancelled) return
      await animate(ball, { scaleY: [1, 0.8, 1], scaleX: [1, 1.14, 1] }, { duration: 0.11 })
      await animate(ball, { x: [-92, -78], y: [300, 190] }, { duration: 0.2, ease: [0, 0.55, 0.45, 1] })
      await animate(ball, { x: [-78, -66], y: [190, 300] }, { duration: 0.19, ease: [0.55, 0, 1, 0.45] })
      if (cancelled) return
      animate(ball, { scaleY: [1, 0.86, 1], scaleX: [1, 1.08, 1] }, { duration: 0.1 })
      // Shot: an arc up and over to the hoop, then straight down through it
      animate(spin, { rotate: [220, 560] }, { duration: 0.55, ease: 'linear' })
      animate(ball, { x: [-66, 0] }, { duration: 0.3, ease: [0.3, 0, 0.3, 1] })
      await animate(ball, { y: [300, -10] }, { duration: 0.3, ease: [0, 0.55, 0.45, 1] })
      if (cancelled) return
      const through = animate(ball, { y: [-10, 150] }, { duration: 0.2, ease: [0.55, 0, 1, 0.45] })
      await wait(80)
      // Swish: the net stretches and springs back; a ring pulses off the rim
      animate($('.op-net'), { scaleY: [1, 1.32, 0.94, 1], skewX: [0, 4, -2, 0] }, { duration: 0.45, ease: 'easeOut' })
      animate($('.op-ring'), { opacity: [0.9, 0], scale: [0.6, 1.8] }, { duration: 0.45, ease: 'easeOut' })
      await through
      if (cancelled) return

      // The ball becomes the Pulse mark; the pulse line draws itself
      animate(ball, { scale: 0.2, opacity: 0 }, { duration: 0.2 })
      animate([$('.op-hoop'), $('.op-front'), $('.op-court')], { opacity: 0 }, { duration: 0.22 })
      animate($('.op-mark'), { opacity: [0, 1], scale: [0.6, 1] }, SPRING)
      // Native animation for the stroke draw (dash offset on a pathLength=1 path)
      el.querySelectorAll<SVGPathElement>('.op-pulse').forEach((p) =>
        p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, delay: 60, easing: 'cubic-bezier(0.4,0,0.2,1)', fill: 'forwards' }),
      )
      animate($('.op-dot'), { scale: [0, 1.25, 1], opacity: [0, 1] }, { duration: 0.3, delay: 0.4 })
      await wait(580)
      if (cancelled) return

      // Glide into the Pulse button on Home if it's on screen; otherwise fade
      const brand = document.querySelector('.home-brand')?.getBoundingClientRect()
      const m = $('.op-mark').getBoundingClientRect()
      if (brand && brand.width > 0 && brand.top >= 0) {
        const dx = brand.left + brand.width / 2 - (m.left + m.width / 2)
        const dy = brand.top + brand.height / 2 - (m.top + m.height / 2)
        animate($('.op-mark'), { x: dx, y: dy, scale: brand.width / m.width }, { type: 'spring', stiffness: 300, damping: 30 })
      } else {
        animate($('.op-mark'), { opacity: 0 }, { duration: 0.3 })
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
      <div className="op-stage">
        <div className="op-court" />
        <div className="op-hoop">
          <span className="op-board" />
          <svg className="op-rim-back" viewBox="0 0 120 24" width="120" height="24">
            <ellipse cx="60" cy="12" rx="52" ry="8" fill="none" stroke="#9A3412" strokeWidth="5" />
          </svg>
          <span className="op-ring" />
        </div>
        <div className="op-ball">
          <svg className="op-ball-in" viewBox="0 0 64 64" width="64" height="64">
            <defs>
              <radialGradient id="opBall" cx="0.36" cy="0.3" r="0.8">
                <stop offset="0" stopColor="#FDBA74" />
                <stop offset="0.45" stopColor="#F97316" />
                <stop offset="1" stopColor="#9A3412" />
              </radialGradient>
            </defs>
            <circle cx="32" cy="32" r="30" fill="url(#opBall)" />
            <g fill="none" stroke="#3B1306" strokeOpacity="0.7" strokeWidth="2.2" strokeLinecap="round">
              <path d="M32 2v60" />
              <path d="M2 32h60" />
              <path d="M11 10c9 7 9 37 0 44" />
              <path d="M53 10c-9 7-9 37 0 44" />
            </g>
            <ellipse cx="23" cy="17" rx="10" ry="5" fill="#FFFFFF" opacity="0.22" transform="rotate(-25 23 17)" />
          </svg>
        </div>
        <div className="op-front">
          <svg className="op-rim-front" viewBox="0 0 120 24" width="120" height="24">
            <path d="M8 12a52 8 0 0 0 104 0" fill="none" stroke="#F97316" strokeWidth="5" strokeLinecap="round" />
          </svg>
          <svg className="op-net" viewBox="0 0 120 80" width="120" height="80">
            <g fill="none" stroke="#E2E8F0" strokeOpacity="0.7" strokeWidth="1.6" strokeLinecap="round">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <path key={i} d={`M${10 + i * 16.6} 2 L${30 + i * 10} 72`} />
              ))}
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <path key={`b${i}`} d={`M${110 - i * 16.6} 2 L${90 - i * 10} 72`} />
              ))}
              <path d="M17 26 H103" />
              <path d="M24 50 H96" />
              <path d="M30 72 H90" />
            </g>
          </svg>
        </div>
        <div className="op-mark">
          <svg viewBox="0 0 640 640" width="96" height="96">
            <defs>
              <linearGradient id="opTile" x1="0" y1="0" x2="0.3" y2="1">
                <stop offset="0" stopColor="#25324A" />
                <stop offset="1" stopColor="#111827" />
              </linearGradient>
              <linearGradient id="opLine" x1="0" x2="1">
                <stop offset="0" stopColor="#22D3EE" />
                <stop offset="1" stopColor="#A5F3FC" />
              </linearGradient>
              <filter id="opGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="18" />
              </filter>
            </defs>
            <rect width="640" height="640" rx="176" fill="url(#opTile)" />
            <rect x="2" y="2" width="636" height="636" rx="174" fill="none" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="4" />
            <path className="op-pulse" pathLength={1} d="M70 348H200L248 238L320 458L388 178L436 348H508" fill="none" stroke="#22D3EE" strokeWidth="58" strokeLinecap="round" strokeLinejoin="round" filter="url(#opGlow)" opacity="0.7" strokeDasharray="1" />
            <path className="op-pulse" pathLength={1} d="M70 348H200L248 238L320 458L388 178L436 348H508" fill="none" stroke="url(#opLine)" strokeWidth="44" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1" />
            <circle className="op-dot" cx="568" cy="348" r="34" fill="#ECFEFF" />
          </svg>
        </div>
      </div>
    </div>
  )
}
