import { useEffect, useRef } from 'react'
import { animate } from 'motion'
import { markOpeningPlayed, openingStyle, type OpeningStyle } from '../lib/opening'

/**
 * Pulse opening (cold start only, after DayLog's Wallet opening), in four styles that all end in
 * the Court Pulse logo gliding into the Pulse button on Home. Overlay: the app loads underneath.
 * Tap to skip; a 4 s failsafe always ends it. Original artwork (no league or team marks).
 */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const PULSE_PATH = 'M60 268H170L200 196L246 340L292 150L322 268H452'
const EASE_OUT = [0.2, 0.8, 0.2, 1] as const

export default function Opening({ onDone, style }: { onDone: () => void; style?: OpeningStyle }) {
  const root = useRef<HTMLDivElement>(null)
  const done = useRef(false)
  const kind = style ?? openingStyle()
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
    const stop = () => cancelled
    const draw = (p: SVGGeometryElement, ms: number, delay = 0, easing = 'cubic-bezier(0.4,0,0.2,1)') =>
      p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: ms, delay, easing, fill: 'forwards' })
    const lines = () => $$<SVGGeometryElement>('.op-line')
    const pulses = () => $$<SVGGeometryElement>('.op-pulse')
    const showAll = () => [...lines(), ...pulses()].forEach((p) => (p.style.strokeDashoffset = '0'))
    const fillTile = (ms = 0.35) => {
      animate($('.op-tile'), { opacity: 1 }, { duration: ms, ease: 'easeOut' })
      animate($('.op-glow'), { opacity: 0.75 }, { duration: 0.4 })
    }

    const sequences: Record<OpeningStyle, () => Promise<void>> = {
      // 1. Court lines draw; a ball dribbles along the centre line, tracing the pulse
      async dribble() {
        animate($('.op-aurora'), { opacity: [0, 0.9], scale: [0.7, 1] }, { duration: 0.5, ease: EASE_OUT })
        lines().forEach((p, i) => draw(p, 420, i * 90))
        await wait(520)
        if (stop()) return
        const guide = $<SVGPathElement>('.op-guide')
        const len = guide.getTotalLength()
        const ball = $<SVGGElement>('.op-ball')
        animate(ball, { opacity: [0, 1] }, { duration: 0.12 })
        await animate(0, 1, {
          duration: 0.95,
          ease: [0.45, 0.05, 0.55, 0.95],
          onUpdate: (t) => {
            const pt = guide.getPointAtLength(t * len)
            ball.setAttribute('transform', `translate(${pt.x} ${pt.y}) rotate(${t * 540})`)
            pulses().forEach((p) => (p.style.strokeDashoffset = String(1 - t)))
          },
        })
        if (stop()) return
        animate(ball, { opacity: 0, scale: 0.3 }, { duration: 0.2 })
        fillTile()
        animate($('.op-logo'), { scale: [1, 1.06, 1] }, { type: 'spring', stiffness: 380, damping: 18 })
        await wait(560)
      },

      // 2. A live dot thumps twice, the pulse shoots across, the court forms around it
      async heartbeat() {
        const dot = $('.op-beat')
        animate($('.op-aurora'), { opacity: [0, 0.6] }, { duration: 0.4 })
        await animate(dot, { opacity: [0, 1], scale: [0.2, 1] }, { duration: 0.22, ease: EASE_OUT })
        await animate(dot, { scale: [1, 1.55, 1, 1.35, 1] }, { duration: 0.62, times: [0, 0.18, 0.42, 0.6, 1], ease: 'easeOut' })
        if (stop()) return
        animate($('.op-aurora'), { opacity: 0.95, scale: [1, 1.08] }, { duration: 0.4 })
        animate(dot, { opacity: 0, scale: 0.4 }, { duration: 0.16 })
        pulses().forEach((p) => draw(p, 380, 0, 'cubic-bezier(0.6,0,0.2,1)'))
        animate($('.op-glow'), { opacity: [0, 0.9] }, { duration: 0.3 })
        await wait(360)
        if (stop()) return
        lines().forEach((p) => (p.style.strokeDashoffset = '0'))
        animate($('.op-court'), { opacity: [0, 1], scale: [1.18, 1] }, { type: 'spring', stiffness: 320, damping: 26 })
        fillTile(0.3)
        await wait(620)
      },

      // 3. Spotlights sweep a dark arena; the court tilts up from the floor and lights up
      async arena() {
        const logo = $('.op-logo')
        showAll()
        pulses().forEach((p) => {
          p.style.strokeDashoffset = '1'
          p.style.visibility = 'hidden' // round caps would show a dot before the draw
        })
        animate($('.op-spot-l'), { opacity: [0, 0.9, 0.55], rotate: [-38, 16] }, { duration: 1.0, ease: 'easeInOut' })
        animate($('.op-spot-r'), { opacity: [0, 0.9, 0.55], rotate: [38, -16] }, { duration: 1.0, ease: 'easeInOut' })
        animate(logo, { opacity: [0, 1] }, { duration: 0.3 })
        animate($('.op-tile'), { opacity: [0, 0.55] }, { duration: 0.6 })
        await animate(logo, { transformPerspective: 600, rotateX: [70, 0], scale: [1.3, 1], y: [70, 0] }, { type: 'spring', stiffness: 120, damping: 18, mass: 1 })
        if (stop()) return
        pulses().forEach((p) => {
          p.style.visibility = 'visible'
          draw(p, 360)
        })
        fillTile(0.3)
        animate([$('.op-spot-l'), $('.op-spot-r')], { opacity: 0 }, { duration: 0.4 })
        animate($('.op-aurora'), { opacity: [0, 0.85] }, { duration: 0.4 })
        await wait(560)
      },

      // 4. TV-sports sting: the logo slams in, a light sweep crosses it, the pulse flickers on
      async broadcast() {
        const logo = $('.op-logo')
        showAll()
        $$<SVGGeometryElement>('.op-pulse').forEach((p) => (p.style.opacity = '0'))
        $('.op-tile').style.opacity = '1'
        animate($('.op-sweep'), { x: ['-120%', '120%'], opacity: [0, 1, 0] }, { duration: 0.5, ease: 'easeInOut' })
        await animate(logo, { opacity: [0, 1], scale: [2.3, 1], filter: ['blur(14px)', 'blur(0px)'] }, { duration: 0.32, ease: [0.7, 0, 0.3, 1] })
        if (stop()) return
        animate(logo, { scale: [1, 0.96, 1.02, 1] }, { duration: 0.35, ease: 'easeOut' })
        animate($('.op-flash'), { opacity: [0, 0.55, 0] }, { duration: 0.35 })
        animate($('.op-aurora'), { opacity: [0, 0.9] }, { duration: 0.35 })
        await animate($('.op-shine'), { x: [-300, 700] }, { duration: 0.55, ease: 'easeInOut' })
        if (stop()) return
        pulses().forEach((p) => p.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }, { opacity: 0.5 }, { opacity: 1 }], { duration: 360, fill: 'forwards' }))
        animate($('.op-glow'), { opacity: 0.75 }, { duration: 0.36 })
        await wait(520)
      },
    }

    ;(async () => {
      await sequences[kind]()
      if (stop()) return
      // Glide into the Pulse button on Home if it's on screen; otherwise fade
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

    const failsafe = setTimeout(finish, 4200) // never trap the app behind the opening
    return () => {
      cancelled = true
      clearTimeout(failsafe)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`opening opening--${kind}`} ref={root} onClick={finish} aria-hidden="true">
      <div className="op-ground" />
      <div className="op-aurora" />
      {kind === 'arena' && (
        <>
          <div className="op-spot op-spot-l" />
          <div className="op-spot op-spot-r" />
        </>
      )}
      {kind === 'broadcast' && (
        <>
          <div className="op-sweep" />
          <div className="op-flash" />
        </>
      )}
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
            <linearGradient id="opShine" x1="0" x2="1">
              <stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <clipPath id="opClip">
              <rect width="512" height="512" rx="114" />
            </clipPath>
          </defs>
          <rect className="op-tile" width="512" height="512" rx="114" fill="url(#opBg)" opacity="0" />
          <g className="op-court" fill="none" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="8">
            <path className="op-line" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d="M60 60H452V452H60Z" />
            <circle className="op-line" pathLength={1} strokeDasharray="1" strokeDashoffset="1" cx="256" cy="268" r="92" />
            <path className="op-line" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d="M160 452V350a96 96 0 0 1 192 0V452" />
          </g>
          <path className="op-guide" d={PULSE_PATH} fill="none" stroke="none" />
          <path className="op-pulse op-glow" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d={PULSE_PATH} fill="none" stroke="#67E8F9" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" filter="url(#opBlur)" opacity="0" />
          <path className="op-pulse" pathLength={1} strokeDasharray="1" strokeDashoffset="1" d={PULSE_PATH} fill="none" stroke="#FFFFFF" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
          <circle className="op-beat" cx="256" cy="268" r="26" fill="#ECFEFF" opacity="0" />
          <g clipPath="url(#opClip)">
            <rect className="op-shine" x="-140" y="-60" width="140" height="640" fill="url(#opShine)" transform="rotate(18)" />
          </g>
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
