import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { supabase } from '../supabase'
import type { FeedHealth } from '../types'
import { ago } from '../lib/time'
import { EASE } from './motion'

/** Shows a quiet warning when a source has failed 3+ runs in a row. Renders nothing when all is well. */
export default function FeedHealthBanner({ category }: { category: 'cyber' | 'nba' }) {
  const [bad, setBad] = useState<FeedHealth[]>([])
  useEffect(() => {
    supabase
      .from('feed_health')
      .select('source,category,last_run,last_ok,fail_streak,last_error')
      .eq('category', category)
      .gte('fail_streak', 3)
      .then(({ data }) => setBad((data as FeedHealth[]) ?? []))
  }, [category])
  return (
    <AnimatePresence>
      {bad.length > 0 && (
        <motion.div
          className="glass glass--danger health"
          role="status"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: EASE }}
        >
          <span className="health-dot" aria-hidden="true" />
          <span>
            <b>{bad.map((b) => b.source).join(', ')}</b> {bad.length === 1 ? 'isn’t' : 'aren’t'} updating
            {bad[0].last_ok ? ` · last good ${ago(bad[0].last_ok)}` : ''}. Everything else is current.
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
