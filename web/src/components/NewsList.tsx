import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import type { NewsItem } from '../types'
import { ago } from '../lib/time'
import { useNow } from '../lib/useNow'
import { useSession } from '../lib/useSession'
import { MiniLogo } from './Logo'
import { sourceLogo } from '../lib/logos'
import { headlineTeamLogo } from '../lib/teams'

type Props = {
  category: 'cyber' | 'nba'
  filters: { id: string; label: string }[] // tag filters; 'all' and 'saved' are added automatically
}

const PAGE = 40
const READ_KEY = (c: string) => `read:${c}`

function loadRead(c: string): Set<number> {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY(c)) ?? '[]'))
  } catch {
    return new Set()
  }
}

export default function NewsList({ category, filters }: Props) {
  const session = useSession()
  const now = useNow(60_000)
  const [filter, setFilter] = useState('all')
  const [items, setItems] = useState<NewsItem[]>([])
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const [read, setRead] = useState<Set<number>>(() => loadRead(category))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [more, setMore] = useState(true)

  const load = useCallback(
    async (offset: number) => {
      setLoading(true)
      setError(null)
      let q = supabase
        .from('news_feed')
        .select('id,category,source,title,url,summary,image_url,tags,published_at,also_sources,also_urls')
        .eq('category', category)
        .order('published_at', { ascending: false })
        .range(offset, offset + PAGE - 1)
      if (filter === 'saved') {
        const ids = [...saved]
        if (!ids.length) {
          setItems([])
          setMore(false)
          setLoading(false)
          return
        }
        q = q.in('id', ids)
      } else if (filter !== 'all') {
        q = q.contains('tags', [filter])
      }
      const { data, error } = await q
      if (error) setError(error.message)
      else {
        setItems((prev) => (offset === 0 ? data : [...prev, ...data]) as NewsItem[])
        setMore((data?.length ?? 0) === PAGE)
      }
      setLoading(false)
    },
    [category, filter, saved],
  )

  useEffect(() => {
    load(0)
    // reload when filter changes; saved set changes only matter on the saved filter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, filter])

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

  const markRead = (id: number) => {
    setRead((prev) => {
      const next = new Set(prev).add(id)
      try {
        localStorage.setItem(READ_KEY(category), JSON.stringify([...next].slice(-800)))
      } catch {
        /* storage unavailable */
      }
      return next
    })
  }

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
    () => [{ id: 'all', label: 'All' }, ...filters, ...(session ? [{ id: 'saved', label: '★ Saved' }] : [])],
    [filters, session],
  )

  return (
    <>
      <div className="chips" role="tablist">
        {chips.map((c) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={filter === c.id}
            className={'chip' + (filter === c.id ? ' chip--on' : '')}
            onClick={() => setFilter(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {error && <div className="banner banner--crit">Couldn't load news: {error}</div>}

      <ul className="news">
        {items.map((it) => (
          <li key={it.id} className={'news-item' + (read.has(it.id) ? ' news-item--read' : '')}>
            <a href={it.url} target="_blank" rel="noopener noreferrer" onClick={() => markRead(it.id)}>
              <div className="news-meta">
                {category === 'nba' && headlineTeamLogo(it.title) && <MiniLogo src={headlineTeamLogo(it.title)} size={20} round={false} />}
                <MiniLogo src={sourceLogo(it.source)} />
                <span className="news-source">{it.source}</span>
                <span className="dot">·</span>
                <span>{ago(it.published_at, now)}</span>
              </div>
              <h3 className="news-title">{it.title}</h3>
              {it.summary && <p className="news-summary">{it.summary}</p>}
              {it.also_sources && it.also_sources.length > 0 && (
                <div className="also">
                  Also covered by {[...new Set(it.also_sources)].join(', ')}
                </div>
              )}
              {it.tags.length > 0 && (
                <div className="news-tags">
                  {it.tags.map((t) => (
                    <span key={t} className={'tag tag--' + t}>
                      {t}
                    </span>
                  ))}
                </div>
              )}
            </a>
            {session && (
              <button
                className={'save' + (saved.has(it.id) ? ' save--on' : '')}
                onClick={() => toggleSave(it.id)}
                aria-label={saved.has(it.id) ? 'Unsave' : 'Save'}
              >
                {saved.has(it.id) ? '★' : '☆'}
              </button>
            )}
          </li>
        ))}
      </ul>

      {!loading && !error && items.length === 0 && (
        <p className="empty">{filter === 'saved' ? 'Nothing saved yet.' : 'No stories here yet.'}</p>
      )}
      {loading && <p className="empty">Loading…</p>}
      {!loading && more && items.length > 0 && (
        <button className="btn btn--ghost btn--wide" onClick={() => load(items.length)}>
          Load more
        </button>
      )}
    </>
  )
}
