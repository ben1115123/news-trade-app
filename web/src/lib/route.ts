// Sub-pages inside the NBA tab: #/nba/game/<id> and #/nba/team/<abbr>.
export type NbaRoute = { kind: 'main' } | { kind: 'game'; id: string } | { kind: 'team'; abbr: string }

export function nbaRoute(): NbaRoute {
  const m = window.location.hash.match(/^#\/nba\/(game|team)\/([A-Za-z0-9]+)/)
  if (!m) return { kind: 'main' }
  return m[1] === 'game' ? { kind: 'game', id: m[2] } : { kind: 'team', abbr: m[2].toLowerCase() }
}
export const openGame = (id: string) => (window.location.hash = `/nba/game/${id}`)
export const openTeam = (abbr: string) => (window.location.hash = `/nba/team/${abbr.toLowerCase()}`)
export function goBack() {
  if (window.history.length > 1) window.history.back()
  else window.location.hash = '/nba'
}
