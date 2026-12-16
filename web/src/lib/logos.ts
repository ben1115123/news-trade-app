// Real brand marks, loaded at runtime from each site's own icon via Google's favicon service
// (the same icon the brand ships for browser tabs and home screens). The service worker caches them.
const FAVICON = (domain: string, size = 128) => `https://www.google.com/s2/favicons?domain=${domain}&sz=${size}`

export const VENDOR_DOMAINS: Record<string, string> = {
  withsecure: 'withsecure.com',
  paloalto: 'paloaltonetworks.com',
  proofpoint: 'proofpoint.com',
}

export const SOURCE_DOMAINS: Record<string, string> = {
  'The Hacker News': 'thehackernews.com',
  BleepingComputer: 'bleepingcomputer.com',
  'Krebs on Security': 'krebsonsecurity.com',
  SecurityWeek: 'securityweek.com',
  'CISA KEV': 'cisa.gov',
  'Palo Alto Advisories': 'paloaltonetworks.com',
  ESPN: 'espn.com',
  'CBS Sports': 'cbssports.com',
  'Yahoo Sports': 'sports.yahoo.com',
}

export const vendorLogo = (tag: string) => (VENDOR_DOMAINS[tag] ? FAVICON(VENDOR_DOMAINS[tag]) : null)
export const sourceLogo = (source: string) => (SOURCE_DOMAINS[source] ? FAVICON(SOURCE_DOMAINS[source], 64) : null)

/** ESPN's official team logo for a team abbreviation (used where the snapshot has no URL). */
export const teamLogo = (abbr: string) => `https://a.espncdn.com/i/teamlogos/nba/500/${abbr.toLowerCase()}.png`
