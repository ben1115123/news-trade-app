import { GLYPHS, type GlyphName } from '../lib/glyphs'

// Two tones only, per the F design: frosted slate for everything, rose for real alerts.
const TONES = {
  slate: { c1: '#E2E8F0', c2: '#334155', glow: '51,65,85' },
  danger: { c1: '#FFE4E6', c2: '#BE123C', glow: '190,18,60' },
  accent: { c1: '#CFFAFE', c2: '#0E7490', glow: '14,116,144' },
} as const

export type Tone = keyof typeof TONES

/** Glossy glass tile with a white glyph: tint, top gloss, inner light edge, coloured drop shadow. */
export default function GlassIcon({ glyph, size = 48, tone = 'slate', label }: { glyph: GlyphName; size?: number; tone?: Tone; label?: string }) {
  const t = TONES[tone]
  const g = GLYPHS[glyph]
  const r = Math.round(size * 0.32)
  const fill = g.mode === 'stroke' ? 'none' : g.mode === 'duo' ? 'rgba(255,255,255,0.25)' : '#FFFFFF'
  const stroke = g.mode === 'fill' ? 'none' : '#FFFFFF'
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        position: 'relative',
        display: 'inline-block',
        flex: 'none',
        width: size,
        height: size,
        borderRadius: r,
        overflow: 'hidden',
        background: t.c2,
        boxShadow: `0 12px 24px -10px rgba(${t.glow},0.85), 0 2px 6px rgba(0,0,0,0.35)`,
      }}
    >
      <span style={{ position: 'absolute', inset: 0, background: `radial-gradient(circle at 30% 22%, ${t.c1}, ${t.c2} 78%)` }} />
      <span
        style={{
          position: 'absolute',
          left: '6%',
          right: '6%',
          top: '3%',
          height: '50%',
          borderRadius: `${r}px ${r}px 50% 50%`,
          background: 'linear-gradient(rgba(255,255,255,0.55), rgba(255,255,255,0.04))',
        }}
      />
      <span
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: r,
          boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.8), inset 0 -10px 16px rgba(0,0,0,0.3), inset 0 0 0 1px rgba(255,255,255,0.25)',
        }}
      />
      <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <svg width={Math.round(size * 0.5)} height={Math.round(size * 0.5)} viewBox="0 0 24 24" style={{ filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.4))' }}>
          <path
            d={g.d}
            fill={fill}
            fillRule={'evenodd' in g && g.evenodd ? 'evenodd' : 'nonzero'}
            stroke={stroke}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </span>
  )
}
