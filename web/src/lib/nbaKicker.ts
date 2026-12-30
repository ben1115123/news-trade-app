import type { Kicker } from '../components/StoryList'

const NBA_LABEL: Record<string, string> = {
  trade: 'Trade', injury: 'Injury', milestone: 'Career high', result: 'Result', streak: 'Streak',
  signing: 'Signing', rumor: 'Rumor', league: 'League',
}
const NBA_ORDER = ['trade', 'injury', 'milestone', 'signing', 'streak', 'rumor', 'result', 'league']
export function nbaKicker(tags: string[]): Kicker {
  const picked = NBA_ORDER.filter((t) => tags.includes(t)).slice(0, 2)
  return picked.length ? { text: picked.map((t) => NBA_LABEL[t]).join(' · '), danger: false } : null
}
