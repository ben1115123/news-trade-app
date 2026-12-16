import { useState, type SyntheticEvent } from 'react'
import { SUPABASE_URL } from '../supabase'
import type { LogoSrc } from '../lib/logos'
import { BUNDLED } from '../lib/brandIcons'

const list = (src: LogoSrc) => (src == null ? [] : Array.isArray(src) ? src : [src])
// Only our own Supabase URLs send CORS headers, so only those are loaded in CORS mode (needed to inspect pixels).
const corsFor = (url: string | undefined) => (url && url.startsWith(SUPABASE_URL) ? 'anonymous' : undefined)

type Fit = { mode: 'pad' | 'fill'; px: number; bg?: string }

/** Looks at the loaded icon: solid coloured corners -> fill the tile; small source -> draw it smaller so it stays sharp. */
function fitFor(img: HTMLImageElement, tile: number): Fit {
  const natural = img.naturalWidth || 512 // SVGs may report 0
  const maxPad = Math.round(tile * 0.62)
  const px = Math.min(maxPad, Math.max(Math.round(tile * 0.42), Math.round(natural / 1.6)))
  try {
    const sameOrigin = new URL(img.currentSrc || img.src, location.href).origin === location.origin
    if (!img.crossOrigin && !sameOrigin) return { mode: 'pad', px }
    const c = document.createElement('canvas')
    c.width = c.height = 16
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return { mode: 'pad', px }
    ctx.drawImage(img, 0, 0, 16, 16)
    const d = ctx.getImageData(0, 0, 16, 16).data
    const at = (x: number, y: number) => Array.from(d.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 4))
    const solid = (pts: number[][]) => pts.every((p) => p[3] > 235)
    const lum = (pts: number[][]) => pts.reduce((s, p) => s + (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]), 0) / pts.length
    const avg = (pts: number[][]) => {
      const c = [0, 1, 2].map((k) => Math.round(pts.reduce((s, p) => s + p[k], 0) / pts.length))
      return `rgb(${c[0]}, ${c[1]}, ${c[2]})`
    }
    const corners = [at(1, 1), at(14, 1), at(1, 14), at(14, 14)]
    const edges = [at(8, 0), at(8, 15), at(0, 8), at(15, 8)]
    // Square icon with a solid, non-white background: already a tile, show it edge to edge.
    if (solid(corners) && lum(corners) < 236) return { mode: 'fill', px: tile }
    // Rounded-square or round badge (transparent corners, coloured edges): fill the tile with the
    // badge colour so it reads as one coloured tile instead of a box inside a box.
    if (solid(edges) && lum(edges) < 236) return { mode: 'fill', px: tile, bg: avg(edges) }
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
  const bundled = url?.startsWith('/brand/') ? BUNDLED[url.slice(7, -4)] : undefined
  const onLoad = (e: SyntheticEvent<HTMLImageElement>) => setFit(bundled != null ? { mode: 'pad', px: 0 } : fitFor(e.currentTarget, size))
  // Bundled vector marks: wordmarks get most of the width, square marks a uniform 58% box.
  const bundledStyle = bundled == null ? null : bundled >= 1.6 ? { width: '80%', height: 'auto', maxHeight: '46%' } : { width: '58%', height: '58%' }
  return (
    <span
      className={'logo-tile' + (danger ? ' logo-tile--danger' : '') + (fit?.mode === 'fill' ? ' logo-tile--fill' : '')}
      style={{ width: size, height: size, borderRadius: r, ...(fit?.bg ? { background: fit.bg } : {}) }}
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
          style={
            bundledStyle
              ? { ...bundledStyle, objectFit: 'contain', opacity: fit ? 1 : 0 }
              : fit?.mode === 'fill'
                ? { width: '100%', height: '100%', borderRadius: r, objectFit: fit.bg ? 'contain' : 'cover' }
                : { opacity: fit ? 1 : 0 }
          }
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
