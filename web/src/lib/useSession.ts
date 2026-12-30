import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../supabase'

// The last known session, so switching tabs doesn't flash "Loading…" while it is read again.
let last: Session | null | undefined

/** undefined = still loading, null = signed out */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(last)
  useEffect(() => {
    const set = (s: Session | null) => {
      last = s
      setSession(s)
    }
    supabase.auth.getSession().then(({ data }) => set(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => set(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}
