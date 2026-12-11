import { createClient } from '@supabase/supabase-js'

// Publishable values: safe to ship in the browser. Access control is enforced by RLS in the database.
export const SUPABASE_URL = 'https://pusrdsluaexhodkziwie.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fuJzCeZ7eOZLl8TZ91ayLg_tccttpVR'

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
})
