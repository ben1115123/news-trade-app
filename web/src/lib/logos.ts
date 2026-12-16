import { SUPABASE_URL } from '../supabase'
import { BUNDLED } from './brandIcons'
import { RASTER } from './brandRaster'

// Brand marks come from our own `logo` edge function, which picks the best icon each company
// publishes (home-screen / manifest icon, else Google's favicon services) and keeps it in the public
// `logos` bucket. The app tries the stored copy first (fast, CDN), then the function (resolves and stores).
export type LogoSrc = string | string[] | null
// Order: bundled vector mark (open icon libraries) or curated site icon, both in public/brand ->
// stored site icon -> logo function (resolves and stores any new company).
export const brandLogo = (domain: string): string[] => [
  ...(domain in BUNDLED ? [`/brand/${domain}.svg`] : RASTER.has(domain) ? [`/brand/${domain}.png`] : []),
  `${SUPABASE_URL}/storage/v1/object/public/logos/v1/${domain}`,
  `${SUPABASE_URL}/functions/v1/logo?domain=${encodeURIComponent(domain)}`,
]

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

export const vendorLogo = (tag: string): LogoSrc => (VENDOR_DOMAINS[tag] ? brandLogo(VENDOR_DOMAINS[tag]) : null)
export const sourceLogo = (source: string): LogoSrc => (SOURCE_DOMAINS[source] ? brandLogo(SOURCE_DOMAINS[source]) : null)

/** ESPN's official team logo for a team abbreviation (used where the snapshot has no URL). */
export const teamLogo = (abbr: string) => `https://a.espncdn.com/i/teamlogos/nba/500/${abbr.toLowerCase()}.png`
/** The NBA league logo, from ESPN's logo CDN. */
export const NBA_LOGO = 'https://a.espncdn.com/i/teamlogos/leagues/500/nba.png'
