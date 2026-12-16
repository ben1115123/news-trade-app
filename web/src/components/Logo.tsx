import { useState, type SyntheticEvent } from 'react'
import { SUPABASE_URL } from '../supabase'
import type { LogoSrc } from '../lib/logos'

const list = (src: LogoSrc) => (src == null ? [] : Array.isArray(src) ? src : [src])
// Only our own Supabase URLs send CORS headers, so only those are loaded in CORS mode (needed to inspect pixels).
const corsFor = (url: string | undefined) => (url && url.startsWith(SUPABASE_URL) ? 'anonymous' : undefined)

type Fit = { mode: 'pad' | 'fill'; px: number }

/** Looks at the loaded icon: solid coloured corners -> fill the tile; small source -> draw it smaller so it stays sharp. */
function fitFor(img: HTMLImageElement, tile: number): Fit {
  const natural = img.naturalWidth || 512 // SVGs may report 0
  const maxPad = Math.round(tile * 0.62)
  const px = Math.min(maxPad, Math.max(Math.round(tile * 0.42), Math.round(natural / 1.6)))
  try {
    if (!img.crossOrigin) return { mode: 'pad', px }
    const c = document.createElement('canvas')
    c.width = c.height = 16
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return { mode: 'pad', px }
    ctx.drawImage(img, 0, 0, 16, 16)
    const d = ctx.getImageData(0, 0, 16, 16).data
    const at = (x: number, y: number) => d.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 4)
    const corners = [at(1, 1), at(14, 1), at(1, 14), at(14, 14)]
    const opaque = corners.every((p) => p[3] > 235)
    const lum = corners.reduce((s, p) => s + (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]), 0) / 4
    // A solid, non-white background means the icon is already a tile: show it edge to edge.
    if (opaque && lum < 236) return { mode: 'fill', px: tile }
  } catch {
    /* pixels not readable: keep the padded layout */
  }
  return { mode: 'pad', px }
}

/**
 * Brand logo on a frosted light tile (app-icon style). Tries each source in turn, then initials.
 */
export function LogoTile({ src, fallback, size = 46, label, danger = false }: { src: LogoSrc; fallback: string; size?: number; label?: string; danger?: boolean }) {
  const urls = list(src)
  const [i, setI] = useState(0)
  const [fit, setFit] = useState<Fit | null>(null)
  const url = urls[i]
  const r = Math.round(size * 0.32)
  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => setFit(fitFor(e.currentTarget, size))
  return (
    <span
      className={'logo-tile' + (danger ? ' logo-tile--danger' : '') + (fit?.mode === 'fill' ? ' logo-tile--fill' : '')}
      style={{ width: size, height: size, borderRadius: r }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {url ? (
        <img
          key={url}
          src={url}
          alt=""
          crossOrigin={corsFor(url)}
          width={fit?.px ?? Math.round(size * 0.62)}
          height={fit?.px ?? Math.round(size * 0.62)}
          style={fit?.mode === 'fill' ? { width: '100%', height: '100%', borderRadius: r, objectFit: 'cover' } : { opacity: fit ? 1 : 0 }}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={onLoad}
          onError={() => {
            setFit(null)
            setI((n) => n + 1)
          }}
        />
      ) : (
        <span className="logo-tile-fb">{fallback}</span>
      )}
      <span className="logo-tile-gloss" style={{ borderRadius: `${r}px ${r}px 50% 50%` }} />
      {danger && <span className="logo-tile-alert" aria-hidden="true" />}
    </span>
  )
}

/** Small inline mark for a news source or team; tries each source, hides itself if none load. */
export function MiniLogo({ src, size = 14, round = true }: { src: LogoSrc; size?: number; round?: boolean }) {
  const urls = list(src)
  const [i, setI] = useState(0)
  const url = urls[i]
  if (!url) return null
  return (
    <img
      key={url}
      className={'mini-logo' + (round ? ' mini-logo--round' : '')}
      src={url}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setI((n) => n + 1)}
    />
  )
}
