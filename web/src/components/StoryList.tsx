import { motion } from 'motion/react'
import type { NewsItem } from '../types'
import { ago } from '../lib/time'
import { itemVariants, listVariants, press } from './motion'

export type Kicker = { text: string; danger: boolean } | null

type Props = {
  items: NewsItem[]
  now: number
  kicker: (tags: string[]) => Kicker
  read?: Set<number>
  onRead?: (id: number) => void
  saved?: Set<number>
  onToggleSave?: (id: number) => void
  /** Lift the most-covered story of the last 24h to the top as a larger lead. */
  lead?: boolean
  /** Group under Today / Yesterday / weekday headers. */
  grouped?: boolean
  /** Show at most this many after the lead (Home). */
  max?: number
}

const KL = 'Asia/Kuala_Lumpur'
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: KL })
function dayLabel(key: string, now: number) {
  const today = dayKey(new Date(now).toISOString())
  const y = new Date(now - 86_400_000).toISOString()
  if (key === today) return 'Today'
  if (key === dayKey(y)) return 'Yesterday'
  return new Date(key + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' })
}
const sourcesOf = (it: NewsItem) => 1 + (it.also_sources ? new Set(it.also_sources).size : 0)

/**
 * Text-first story list (after Reeder / Unread / Apple News): kicker, headline, one quiet meta line.
 * No per-row icons; the headline carries the row.
 */
export default function StoryList({ items, now, kicker, read, onRead, saved, onToggleSave, lead = false, grouped = true, max }: Props) {
  // Lead: the story most outlets are running in the last 24h (ties -> newest), if covered by 2+.
  const recent = items.filter((i) => now - Date.parse(i.published_at) < 86_400_000)
  const top = lead ? [...recent].sort((a, b) => sourcesOf(b) - sourcesOf(a) || Date.parse(b.published_at) - Date.parse(a.published_at))[0] : undefined
  const leadItem = top && sourcesOf(top) >= 2 ? top : undefined
  const rest = (leadItem ? items.filter((i) => i.id !== leadItem.id) : items).slice(0, max ?? Infinity)

  const groups: { key: string; items: NewsItem[] }[] = []
  for (const it of rest) {
    const k = grouped ? dayKey(it.published_at) : 'all'
    const g = groups[groups.length - 1]
    if (g && g.key === k) g.items.push(it)
    else groups.push({ key: k, items: [it] })
  }

  const meta = (it: NewsItem) => {
    const n = sourcesOf(it)
    return (
      <span className="st-meta">
        <span>{it.source}</span>
        <span className="st-dot">·</span>
        <span>{ago(it.published_at, now)}</span>
        {n > 1 && <span className="st-count">{n} sources</span>}
      </span>
    )
  }

  const row = (it: NewsItem) => {
    const k = kicker(it.tags)
    const isRead = read?.has(it.id)
    return (
      <motion.li key={it.id} variants={itemVariants} className={'st-row' + (isRead ? ' st-row--read' : '')}>
        <motion.a className="st-link" href={it.url} target="_blank" rel="noopener noreferrer" onClick={() => onRead?.(it.id)} {...press}>
          {k && <span className={'st-kicker' + (k.danger ? ' st-kicker--danger' : '')}>{k.text}</span>}
          <span className="st-title">{it.title}</span>
          {meta(it)}
        </motion.a>
        {onToggleSave && (
          <button className={'st-save' + (saved?.has(it.id) ? ' st-save--on' : '')} onClick={() => onToggleSave(it.id)} aria-label={saved?.has(it.id) ? 'Unsave' : 'Save'}>
            {saved?.has(it.id) ? '★' : '☆'}
          </button>
        )}
      </motion.li>
    )
  }

  return (
    <div className="st">
      {leadItem && (
        <motion.a
          className={'st-lead glass' + (read?.has(leadItem.id) ? ' st-row--read' : '')}
          href={leadItem.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onRead?.(leadItem.id)}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          {...press}
        >
          <span className="st-lead-kick">
            <span className="st-kicker st-kicker--lead">Most covered</span>
            {kicker(leadItem.tags) && (
              <span className={'st-kicker' + (kicker(leadItem.tags)!.danger ? ' st-kicker--danger' : '')}>{kicker(leadItem.tags)!.text}</span>
            )}
          </span>
          <span className="st-lead-title">{leadItem.title}</span>
          {leadItem.summary && <span className="st-lead-sum">{leadItem.summary}</span>}
          {meta(leadItem)}
        </motion.a>
      )}
      {groups.map((g) => (
        <section key={g.key} className="st-group">
          {grouped && (
            <h3 className="st-day">
              {dayLabel(g.key, now)}
              <span>{g.items.length}</span>
            </h3>
          )}
          <motion.ul className="st-list" variants={listVariants} initial="hidden" animate="show">
            {g.items.map(row)}
          </motion.ul>
        </section>
      ))}
    </div>
  )
}

/** Placeholder rows while a list loads. */
export function StorySkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <ul className="st-list" aria-label="Loading stories">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="st-row">
          <span className="st-link">
            <span className="skel" style={{ height: 10, width: '28%', borderRadius: 6 }} />
            <span className="skel" style={{ height: 16, width: '92%', borderRadius: 6, marginTop: 8 }} />
            <span className="skel" style={{ height: 16, width: '70%', borderRadius: 6, marginTop: 6 }} />
            <span className="skel" style={{ height: 10, width: '40%', borderRadius: 6, marginTop: 10 }} />
          </span>
        </li>
      ))}
    </ul>
  )
}
