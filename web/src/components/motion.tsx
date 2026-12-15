import { animate, motion, useMotionValue, useTransform, type Variants } from 'motion/react'
import { useEffect } from 'react'

/** Shared easing: quick out, soft landing. */
export const EASE = [0.22, 1, 0.36, 1] as const

export const listVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.035, delayChildren: 0.04 } },
}

export const itemVariants: Variants = {
  hidden: { opacity: 0, y: 12, filter: 'blur(4px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.38, ease: EASE } },
}

export const fadeUp = {
  initial: { opacity: 0, y: 14, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  transition: { duration: 0.45, ease: EASE },
}

/** Spring press feedback for anything tappable. */
export const press = { whileTap: { scale: 0.97 }, transition: { type: 'spring', stiffness: 600, damping: 32 } } as const

/** Tiny haptic tick where the platform supports it (Android); silently ignored elsewhere. */
export function tick() {
  try {
    navigator.vibrate?.(8)
  } catch {
    /* not supported */
  }
}

/** Number that counts up to its value when it appears or changes. */
export function CountUp({ value, decimals = 0, prefix = '', suffix = '', duration = 0.9 }: { value: number; decimals?: number; prefix?: string; suffix?: string; duration?: number }) {
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => `${prefix}${v.toFixed(decimals)}${suffix}`)
  useEffect(() => {
    const c = animate(mv, value, { duration, ease: EASE })
    return () => c.stop()
  }, [mv, value, duration])
  return <motion.span>{text}</motion.span>
}

/** Shimmering placeholder block. */
export function Skeleton({ h = 16, w = '100%', r = 10, style }: { h?: number; w?: number | string; r?: number; style?: React.CSSProperties }) {
  return <span className="skel" style={{ display: 'block', height: h, width: w, borderRadius: r, ...style }} />
}
