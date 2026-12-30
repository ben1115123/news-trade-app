import type { NewsItem } from '../types'

const LABEL: Record<string, string> = {
  'zero-day': 'Zero-day', exploited: 'Exploited', kev: 'KEV', ransomware: 'Ransomware', breach: 'Breach', apt: 'APT',
  malware: 'Malware', phishing: 'Phishing', legal: 'Law', ai: 'AI', patch: 'Patch', vuln: 'Vuln', advisory: 'Advisory', critical: 'Critical',
}
const DANGER = new Set(['zero-day', 'exploited', 'kev', 'critical'])

export function kicker(tags: string[]): { text: string; danger: boolean } | null {
  const order = ['zero-day', 'exploited', 'kev', 'ransomware', 'breach', 'apt', 'malware', 'phishing', 'legal', 'ai', 'patch', 'vuln']
  const picked = order.filter((t) => tags.includes(t)).slice(0, 2)
  if (!picked.length) return null
  return { text: picked.map((t) => LABEL[t]).join(' · '), danger: picked.some((t) => DANGER.has(t)) }
}

export type Kev = { item: NewsItem; cve: string; product: string; name: string; due: Date | null; outlets: number }

export function parseKev(item: NewsItem): Omit<Kev, 'outlets'> {
  const [cve, rest = ''] = item.title.split(/:\s(.+)/)
  const [product, name] = rest.includes(' — ') ? rest.split(' — ') : ['', rest]
  const m = (item.summary ?? '').match(/(?:Patch by|Action due)\s(\d{4}-\d{2}-\d{2})/)
  return { item, cve, product, name: name || rest, due: m ? new Date(m[1] + 'T23:59:00Z') : null }
}

