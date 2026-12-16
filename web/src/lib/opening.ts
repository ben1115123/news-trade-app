// When the "Swish" opening plays (components/Opening.tsx). Same rules as DayLog's opening:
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
