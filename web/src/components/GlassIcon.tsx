import { ICONS, type GlyphName } from '../lib/glyphs'

// Two tones per the F design: frosted slate for everything, rose for real alerts (+ a cyan accent).
const TONES = {
  slate: { c1: '#E2E8F0', c2: '#334155', glow: '51,65,85' },
  danger: { c1: '#FFE4E6', c2: '#BE123C', glow: '190,18,60' },
  accent: { c1: '#CFFAFE', c2: '#0E7490', glow: '14,116,144' },
} as const

export type Tone = keyof typeof TONES

/** Glossy glass tile: tint, top gloss, inner light edge, coloured drop shadow, Phosphor glyph in white. */
export default function GlassIcon({ glyph, size = 48, tone = 'slate', label }: { glyph: GlyphName; size?: number; tone?: Tone; label?: string }) {
  const t = TONES[tone]
  const Glyph = ICONS[glyph]
  const r = Math.round(size * 0.32)
  return (
    <span
      className={'gicon' + (tone === 'danger' ? ' gicon--danger' : '')}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        width: size,
        height: size,
        borderRadius: r,
        background: t.c2,
        boxShadow: `0 12px 24px -10px rgba(${t.glow},0.85), 0 2px 6px rgba(0,0,0,0.35)`,
      }}
    >
      <span className="gicon-tint" style={{ background: `radial-gradient(circle at 30% 22%, ${t.c1}, ${t.c2} 78%)` }} />
      <span className="gicon-gloss" style={{ borderRadius: `${r}px ${r}px 50% 50%` }} />
      <span className="gicon-edge" style={{ borderRadius: r }} />
      <span className="gicon-glyph">
        <Glyph size={Math.round(size * 0.54)} color="#FFFFFF" weight={tone === 'danger' ? 'fill' : 'duotone'} />
      </span>
    </span>
  )
}
