import { useCallback, useEffect, useMemo, useState } from 'react'
import { LogoTile, MiniLogo } from '../components/Logo'
import { vendorLogo, sourceLogo } from '../lib/logos'
import { companyFor } from '../lib/companies'
import { motion } from 'motion/react'
import { CountUp, Skeleton, fadeUp, itemVariants, listVariants, press, tick } from '../components/motion'
import GlassIcon, { type Tone } from '../components/GlassIcon'
import FeedHealthBanner from '../components/FeedHealthBanner'
import CyberMark from '../components/CyberMark'
import { supabase } from '../supabase'
import type { NewsItem } from '../types'
import type { GlyphName } from '../lib/glyphs'
import { ago } from '../lib/time'
import { useNow } from '../lib/useNow'
import { useSession } from '../lib/useSession'

const COLS = 'id,category,source,title,url,summary,image_url,tags,published_at,also_sources'
const PAGE = 30
const DAY = 86_400_000

const TOPICS: { tag: string; label: string }[] = [
  { tag: 'exploited', label: 'Exploited' },
  { tag: 'kev', label: 'CISA KEV' },
  { tag: 'zero-day', label: 'Zero-day' },
  { tag: 'ransomware', label: 'Ransomware' },
  { tag: 'breach', label: 'Breaches' },
  { tag: 'vuln', label: 'Vulns' },
  { tag: 'malware', label: 'Malware' },
  { tag: 'apt', label: 'APT' },
  { tag: 'phishing', label: 'Phishing' },
  { tag: 'legal', label: 'Arrests & law' },
  { tag: 'ai', label: 'AI' },
  { tag: 'patch', label: 'Patches' },
]
const VENDORS = [
  { tag: 'withsecure', name: 'WithSecure', mark: 'WS' },
  { tag: 'paloalto', name: 'Palo Alto', mark: 'PA' },
  { tag: 'proofpoint', name: 'Proofpoint', mark: 'PP' },
]
const LABEL: Record<string, string> = {
  'zero-day': 'Zero-day', exploited: 'Exploited', kev: 'KEV', ransomware: 'Ransomware', breach: 'Breach', apt: 'APT',
  malware: 'Malware', phishing: 'Phishing', legal: 'Law', ai: 'AI', patch: 'Patch', vuln: 'Vuln', advisory: 'Advisory', critical: 'Critical',
}
const DANGER = new Set(['zero-day', 'exploited', 'kev', 'critical'])

function iconFor(tags: string[]): { glyph: GlyphName; tone: Tone } {
  const has = (t: string) => tags.includes(t)
  if (has('zero-day')) return { glyph: 'bolt', tone: 'danger' }
  if (has('exploited') || has('kev')) return { glyph: 'alert', tone: 'danger' }
  if (has('ransomware')) return { glyph: 'lock', tone: 'slate' }
  if (has('breach')) return { glyph: 'key', tone: 'slate' }
  if (has('apt')) return { glyph: 'radar', tone: 'slate' }
  if (has('malware')) return { glyph: 'bug', tone: 'slate' }
  if (has('phishing')) return { glyph: 'hook', tone: 'slate' }
  if (has('legal')) return { glyph: 'gavel', tone: 'slate' }
  if (has('ai')) return { glyph: 'spark', tone: 'slate' }
  if (has('patch')) return { glyph: 'check', tone: 'slate' }
  if (has('vuln') || has('cve')) return { glyph: 'shield', tone: 'slate' }
  return { glyph: 'doc', tone: 'slate' }
}

function kicker(tags: string[]): { text: string; danger: boolean } | null {
  const order = ['zero-day', 'exploited', 'kev', 'ransomware', 'breach', 'apt', 'malware', 'phishing', 'legal', 'ai', 'patch', 'vuln']
  const picked = order.filter((t) => tags.includes(t)).slice(0, 2)
  if (!picked.length) return null
  return { text: picked.map((t) => LABEL[t]).join(' · '), danger: picked.some((t) => DANGER.has(t)) }
}

type Kev = { item: NewsItem; cve: string; product: string; name: string; due: Date | null; outlets: number }

function parseKev(item: NewsItem): Omit<Kev, 'outlets'> {
  const [cve, rest = ''] = item.title.split(/:\s(.+)/)
  const [product, name] = rest.includes(' — ') ? rest.split(' — ') : ['', rest]
  const m = (item.summary ?? '').match(/(?:Patch by|Action due)\s(\d{4}-\d{2}-\d{2})/)
  return { item, cve, product, name: name || rest, due: m ? new Date(m[1] + 'T23:59:00Z') : null }
}

const READ_KEY = 'read:cyber'
function loadRead(): Set<number> {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

export default function CyberPage() {
  const now = useNow(60_000)
  const session = useSession()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [newToday, setNewToday] = useState<number | null>(null)
  const [kev, setKev] = useState<Kev | null>(null)
  const [kevLoaded, setKevLoaded] = useState(false)
  const [vendorKev, setVendorKev] = useState<Record<string, number>>({})
  const [filter, setFilter] = useState('all')
  const [items, setItems] = useState<NewsItem[]>([])
  const [more, setMore] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const [read, setRead] = useState<Set<number>>(loadRead)

  // Header numbers, KEV spotlight, vendor KEV counts
  useEffect(() => {
    const weekAgo = new Date(Date.now() - 7 * DAY).toISOString()
    supabase.rpc('news_tag_counts', { p_category: 'cyber' }).then(({ data }) => {
      const m: Record<string, number> = {}
      for (const r of (data ?? []) as { tag: string; n: number }[]) m[r.tag] = Number(r.n)
      setCounts(m)
    })
    supabase
      .from('news_feed')
      .select('id', { count: 'exact', head: true })
      .eq('category', 'cyber')
      .gte('published_at', new Date(Date.now() - DAY).toISOString())
      .then(({ count }) => setNewToday(count ?? 0))
    supabase
      .from('news_feed')
      .select(COLS)
      .eq('source', 'CISA KEV')
      .order('published_at', { ascending: false })
      .limit(1)
      .then(async ({ data }) => {
        const it = (data?.[0] as NewsItem) ?? null
        if (!it) {
          setKevLoaded(true)
          return
        }
        const k = parseKev(it)
        const { count } = await supabase
          .from('news_items')
          .select('id', { count: 'exact', head: true })
          .eq('category', 'cyber')
          .neq('source', 'CISA KEV')
          .or(`title.ilike.*${k.cve}*,summary.ilike.*${k.cve}*`)
        setKev({ ...k, outlets: count ?? 0 })
        setKevLoaded(true)
      })
    supabase
      .from('news_feed')
      .select('tags')
      .eq('source', 'CISA KEV')
      .gte('published_at', weekAgo)
      .overlaps('tags', VENDORS.map((v) => v.tag))
      .then(({ data }) => {
        const m: Record<string, number> = {}
        for (const r of (data ?? []) as { tags: string[] }[]) for (const v of VENDORS) if (r.tags.includes(v.tag)) m[v.tag] = (m[v.tag] ?? 0) + 1
        setVendorKev(m)
      })
  }, [])

  useEffect(() => {
    if (!session) {
      setSaved(new Set())
      return
    }
    supabase
      .from('news_saved')
      .select('item_id')
      .then(({ data }) => setSaved(new Set((data ?? []).map((r) => r.item_id as number))))
  }, [session])

  const load = useCallback(
    async (offset: number) => {
      setLoading(true)
      setError(null)
      let q = supabase.from('news_feed').select(COLS).eq('category', 'cyber').order('published_at', { ascending: false }).range(offset, offset + PAGE - 1)
      if (filter === 'saved') {
        const ids = [...saved]
        if (!ids.length) {
          setItems([])
          setMore(false)
          setLoading(false)
          return
        }
        q = q.in('id', ids)
      } else if (filter !== 'all') q = q.contains('tags', [filter])
      const { data, error } = await q
      if (error) setError(error.message)
      else {
        setItems((prev) => (offset === 0 ? (data as NewsItem[]) : [...prev, ...(data as NewsItem[])]))
        setMore((data?.length ?? 0) === PAGE)
      }
      setLoading(false)
    },
    [filter, saved],
  )

  useEffect(() => {
    load(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  const markRead = (id: number) =>
    setRead((prev) => {
      const next = new Set(prev).add(id)
      try {
        localStorage.setItem(READ_KEY, JSON.stringify([...next].slice(-800)))
      } catch {
        /* storage unavailable */
      }
      return next
    })

  const toggleSave = async (id: number) => {
    if (!session) return
    if (saved.has(id)) {
      setSaved((s) => {
        const n = new Set(s)
        n.delete(id)
        return n
      })
      await supabase.from('news_saved').delete().eq('item_id', id)
    } else {
      setSaved((s) => new Set(s).add(id))
      await supabase.from('news_saved').insert({ item_id: id })
    }
  }

  const chips = useMemo(
    () => [
      { tag: 'all', label: 'All', n: counts._all as number | undefined },
      ...TOPICS.filter((t) => (counts[t.tag] ?? 0) > 0).map((t) => ({ ...t, n: counts[t.tag] as number | undefined })),
      ...(session ? [{ tag: 'saved', label: '★ Saved', n: saved.size || undefined }] : []),
    ],
    [counts, session, saved.size],
  )

  const pick = (tag: string) => {
    tick()
    setFilter((f) => (f === tag ? 'all' : tag))
  }

  const daysLeft = kev?.due ? Math.ceil((kev.due.getTime() - now) / DAY) : null
  const kevIsNew = kev ? now - Date.parse(kev.item.published_at) < 3 * DAY : false
  const ransom = kev?.item.tags.includes('ransomware') ?? false

  return (
    <>
      <motion.header className="cy-head" {...fadeUp}>
        <span className="nba-mark" aria-hidden="true">
          <CyberMark size={34} />
        </span>
        <div style={{ flex: 1 }}>
          <h1>Cyber</h1>
          <div className="sub" style={{ margin: 0 }}>
            {newToday == null ? '…' : `${newToday} new in the last 24h`} · 4 outlets, CISA + Palo Alto
          </div>
        </div>
      </motion.header>
      <FeedHealthBanner category="cyber" />

      {!kevLoaded && (
        <div className="glass glass--hero kev" aria-hidden="true">
          <Skeleton h={24} w={120} r={8} />
          <div style={{ display: 'flex', gap: 14, marginTop: 16 }}>
            <Skeleton h={56} w={56} r={18} />
            <div style={{ flex: 1 }}>
              <Skeleton h={12} w="60%" />
              <Skeleton h={18} style={{ marginTop: 8 }} />
              <Skeleton h={18} w="80%" style={{ marginTop: 6 }} />
            </div>
          </div>
          <div className="kev-tiles">
            <Skeleton h={58} r={16} />
            <Skeleton h={58} r={16} />
            <Skeleton h={58} r={16} />
          </div>
        </div>
      )}

      {kev && (
        <motion.a className="glass glass--hero glass--danger kev" href={kev.item.url} target="_blank" rel="noopener noreferrer" {...fadeUp} {...press}>
          <div className="row-between">
            <span className="live-badge">{kevIsNew ? 'NEW IN KEV' : 'LATEST IN KEV'}</span>
            <span className="small muted">{ago(kev.item.published_at, now)}</span>
          </div>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginTop: 16 }}>
            {(() => {
              const co = companyFor(kev.item.title)
              return co ? (
                <LogoTile src={co.logo} fallback={co.name.slice(0, 2).toUpperCase()} size={56} danger label={co.name} />
              ) : (
                <GlassIcon glyph="alert" tone="danger" size={56} />
              )
            })()}
            <div style={{ minWidth: 0 }}>
              <div className="kev-cve">
                {kev.cve}
                {kev.product && <span className="muted"> · {kev.product}</span>}
              </div>
              <div className="kev-title">{kev.name}</div>
            </div>
          </div>
          <div className="kev-tiles">
            <div className="tile">
              <div className="num" style={{ color: daysLeft != null && daysLeft <= 7 ? 'var(--neg)' : undefined }}>
                {daysLeft == null ? '—' : daysLeft < 0 ? 'Overdue' : <CountUp value={daysLeft} suffix="d" />}
              </div>
              <div className="lbl">to patch{kev.due ? ` (${kev.due.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })})` : ''}</div>
            </div>
            <div className="tile">
              <div className="num" style={{ color: 'var(--neg)' }}>{ransom ? 'Ransom' : 'Yes'}</div>
              <div className="lbl">{ransom ? 'used by gangs' : 'exploited'}</div>
            </div>
            <div className="tile">
              <div className="num"><CountUp value={kev.outlets} /></div>
              <div className="lbl">{kev.outlets === 1 ? 'outlet covering' : 'outlets covering'}</div>
            </div>
          </div>
        </motion.a>
      )}

      <div className="sec-head">
        <h2 className="h2">Your vendors</h2>
        <span className="small muted">mentions, last 7 days</span>
      </div>
      <motion.div className="vendors" variants={listVariants} initial="hidden" animate="show">
        {VENDORS.map((v) => (
          <motion.button key={v.tag} variants={itemVariants} {...press} className={'glass vendor' + (filter === v.tag ? ' vendor--on' : '')} onClick={() => pick(v.tag)} aria-pressed={filter === v.tag}>
            <LogoTile src={vendorLogo(v.tag)} fallback={v.mark} size={46} />
            <span style={{ fontSize: 12, fontWeight: 700 }}>{v.name}</span>
            <span className="num"><CountUp value={counts[v.tag] ?? 0} /></span>
            {(vendorKev[v.tag] ?? 0) > 0 && <span className="vendor-kev">{vendorKev[v.tag]} in KEV</span>}
          </motion.button>
        ))}
      </motion.div>

      <div className="chips" role="tablist" style={{ marginTop: 22 }}>
        {chips.map((c) => (
          <motion.button
            key={c.tag}
            role="tab"
            aria-selected={filter === c.tag}
            className={'chip' + (filter === c.tag ? ' chip--on' : '')}
            onClick={() => {
              tick()
              setFilter(c.tag)
            }}
            whileTap={{ scale: 0.94 }}
          >
            {filter === c.tag && <motion.span layoutId="cyber-chip" className="chip-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
            {c.label}
            {c.n != null && <span className="chip-n">{c.n}</span>}
          </motion.button>
        ))}
      </div>
      {VENDORS.some((v) => v.tag === filter) && (
        <p className="sub">Showing {VENDORS.find((v) => v.tag === filter)?.name} stories · tap the tile again to clear</p>
      )}

      {error && <div className="banner banner--crit">Couldn't load stories: {error}</div>}

      {items.length > 0 && (
        <motion.div key={filter} className="glass story-panel" variants={listVariants} initial="hidden" animate="show">
          {items.map((it) => {
            const ic = iconFor(it.tags)
            const k = kicker(it.tags)
            const co = companyFor(it.title, it.source)
            const others = it.also_sources ? new Set(it.also_sources).size : 0
            return (
              <motion.div key={it.id} variants={itemVariants} className={'story' + (read.has(it.id) ? ' story--read' : '')}>
                {co ? (
                  <LogoTile src={co.logo} fallback={co.name.slice(0, 2).toUpperCase()} size={48} danger={ic.tone === 'danger'} label={co.name} />
                ) : (
                  <GlassIcon glyph={ic.glyph} tone={ic.tone} size={48} />
                )}
                <a className="story-body" href={it.url} target="_blank" rel="noopener noreferrer" onClick={() => markRead(it.id)}>
                  {k && <span className={'kicker' + (k.danger ? ' kicker--danger' : '')}>{k.text}</span>}
                  <span className="story-title">{it.title}</span>
                  <span className="story-meta">
                    <MiniLogo src={sourceLogo(it.source)} />
                    {it.source} · {ago(it.published_at, now)}
                    {others > 0 && ` · +${others} source${others > 1 ? 's' : ''}`}
                  </span>
                </a>
                {session && (
                  <button className={'story-save' + (saved.has(it.id) ? ' story-save--on' : '')} onClick={() => toggleSave(it.id)} aria-label={saved.has(it.id) ? 'Unsave' : 'Save'}>
                    {saved.has(it.id) ? '★' : '☆'}
                  </button>
                )}
              </motion.div>
            )
          })}
        </motion.div>
      )}

      {!loading && !error && items.length === 0 && <p className="empty">{filter === 'saved' ? 'Nothing saved yet.' : 'No stories here yet.'}</p>}
      {loading && items.length === 0 && (
        <div className="glass story-panel" aria-label="Loading stories">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="story">
              <Skeleton h={48} w={48} r={16} />
              <div style={{ flex: 1 }}>
                <Skeleton h={10} w="35%" />
                <Skeleton h={15} style={{ marginTop: 8 }} />
                <Skeleton h={10} w="50%" style={{ marginTop: 8 }} />
              </div>
            </div>
          ))}
        </div>
      )}
      {loading && items.length > 0 && <p className="empty">Loading…</p>}
      {!loading && more && items.length > 0 && (
        <button className="btn btn--ghost btn--wide" style={{ marginTop: 14 }} onClick={() => load(items.length)}>
          Load more
        </button>
      )}
    </>
  )
}
