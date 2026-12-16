// When the opening plays (components/Opening.tsx). Same rules as DayLog's opening:
// cold start only (at most once every 4 h, since iOS reloads an evicted home-screen app often),
// never under reduced motion or automation, and ?opening replays it on demand.
const COOLDOWN_MS = 4 * 60 * 60 * 1000
const KEY = 'pulse_opening_at'

export function shouldPlayOpening(now = Date.now()): boolean {
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  if (navigator.webdriver && !/[?&]opening\b/.test(location.search)) return false
  if (/[?&]opening\b/.test(location.search)) return true
  try {
    return now - Number(localStorage.getItem(KEY) || 0) >= COOLDOWN_MS
  } catch {
    return true
  }
}

export function markOpeningPlayed() {
  try {
    localStorage.setItem(KEY, String(Date.now()))
  } catch (err) {
    console.error('[pulse] opening flag not saved:', err)
  }
}

// Opening styles (Ben picks one; try them all at #/openings).
export const OPENING_STYLES = [
  { id: 'dribble', name: 'Dribble', idea: 'Court lines draw; a ball dribbles along the centre line tracing the pulse' },
  { id: 'heartbeat', name: 'Heartbeat', idea: 'A live dot thumps twice, the pulse shoots across, the court forms around it' },
  { id: 'arena', name: 'Arena', idea: 'Spotlights sweep a dark arena; the court tilts up from the floor and lights up' },
  { id: 'broadcast', name: 'Broadcast', idea: 'A TV-sports sting: the logo slams in, a light sweep crosses it, the pulse flickers on' },
] as const
export type OpeningStyle = (typeof OPENING_STYLES)[number]['id']
const STYLE_KEY = 'pulse_opening_style'

export function openingStyle(): OpeningStyle {
  const q = new URLSearchParams(location.search).get('opening')
  const ok = (s: string | null): s is OpeningStyle => !!s && OPENING_STYLES.some((o) => o.id === s)
  if (ok(q)) return q
  try {
    const saved = localStorage.getItem(STYLE_KEY)
    if (ok(saved)) return saved
  } catch {
    /* storage blocked: default */
  }
  return 'broadcast' // Ben's pick, 17 Dec 2026
}

export function setOpeningStyle(s: OpeningStyle) {
  try {
    localStorage.setItem(STYLE_KEY, s)
  } catch (err) {
    console.error('[pulse] opening style not saved:', err)
  }
}
