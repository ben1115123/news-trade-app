import { teamLogo } from './logos'

// Team nickname -> ESPN abbreviation (ESPN's logo CDN uses these). Case-sensitive match on whole words.
const TEAMS: [RegExp, string][] = [
  [/\bHawks\b/, 'atl'], [/\bCeltics\b/, 'bos'], [/\bNets\b/, 'bkn'], [/\bHornets\b/, 'cha'], [/\bBulls\b/, 'chi'],
  [/\bCav(alier)?s\b/, 'cle'], [/\bMav(erick)?s\b/, 'dal'], [/\bNuggets\b/, 'den'], [/\bPistons\b/, 'det'],
  [/\bWarriors\b/, 'gs'], [/\bRockets\b/, 'hou'], [/\bPacers\b/, 'ind'], [/\bClippers\b/, 'lac'], [/\bLakers\b/, 'lal'],
  [/\bGrizzlies\b/, 'mem'], [/\bHeat\b/, 'mia'], [/\bBucks\b/, 'mil'], [/\b(Timber)?[Ww]olves\b/, 'min'],
  [/\bPelicans\b/, 'no'], [/\bKnicks\b/, 'ny'], [/\bThunder\b/, 'okc'], [/\bMagic\b/, 'orl'], [/\b(76ers|Sixers)\b/, 'phi'],
  [/\bSuns\b/, 'phx'], [/\b(Trail )?Blazers\b/, 'por'], [/\bKings\b/, 'sac'], [/\bSpurs\b/, 'sa'], [/\bRaptors\b/, 'tor'],
  [/\bJazz\b/, 'utah'], [/\bWizards\b/, 'wsh'],
]

/** Logo of the first team named in a headline, or null. */
export function headlineTeamLogo(title: string): string | null {
  let best: { at: number; abbr: string } | null = null
  for (const [re, abbr] of TEAMS) {
    const m = re.exec(title)
    if (m && (!best || m.index < best.at)) best = { at: m.index, abbr }
  }
  return best ? teamLogo(best.abbr) : null
}
