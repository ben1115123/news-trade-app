import { useId } from 'react'

/** The Cyber section's emblem (original): a gradient shield carrying the app's pulse line. */
export default function CyberMark({ size = 34, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id={`cm-f-${id}`} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="0.55" stopColor="#3B82F6" />
          <stop offset="1" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id={`cm-g-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M24 3.5 41 9.8V22c0 10.9-7.1 19.3-17 22.5C14.1 41.3 7 32.9 7 22V9.8L24 3.5Z" fill={`url(#cm-f-${id})`} />
      <path d="M24 5.7 39 11.3V18C33.5 20.6 28.6 21.4 24 21.4S14.5 20.6 9 18v-6.7l15-5.6Z" fill={`url(#cm-g-${id})`} />
      <path d="M12.5 25.5H18l2.6-6.2 4.3 12 3.1-8.3 1.6 2.5H35.5" fill="none" stroke="#FFFFFF" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
