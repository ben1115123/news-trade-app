import { useState } from 'react'

/**
 * Brand logo on a frosted light tile (app-icon style), so dark and coloured marks both read on the glass UI.
 * Falls back to the initials if the image can't load (offline, blocked).
 */
export function LogoTile({ src, fallback, size = 46, label, danger = false }: { src: string | null; fallback: string; size?: number; label?: string; danger?: boolean }) {
  const [ok, setOk] = useState(true)
  const r = Math.round(size * 0.32)
  return (
    <span className={'logo-tile' + (danger ? ' logo-tile--danger' : '')} style={{ width: size, height: size, borderRadius: r }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {src && ok ? (
        <img src={src} alt="" width={Math.round(size * 0.62)} height={Math.round(size * 0.62)} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setOk(false)} />
      ) : (
        <span className="logo-tile-fb">{fallback}</span>
      )}
      <span className="logo-tile-gloss" style={{ borderRadius: `${r}px ${r}px 50% 50%` }} />
      {danger && <span className="logo-tile-alert" aria-hidden="true" />}
    </span>
  )
}

/** Small inline mark for a news source or team; hides itself if it can't load. */
export function MiniLogo({ src, size = 14, round = true }: { src: string | null; size?: number; round?: boolean }) {
  const [ok, setOk] = useState(true)
  if (!src || !ok) return null
  return (
    <img
      className={'mini-logo' + (round ? ' mini-logo--round' : '')}
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setOk(false)}
    />
  )
}
