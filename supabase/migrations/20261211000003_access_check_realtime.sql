-- Lets the app tell "not allowlisted" apart from "no data yet".
create or replace function public.am_i_allowed()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$ select private.is_allowed(); $$;
revoke all on function public.am_i_allowed() from public, anon;
grant execute on function public.am_i_allowed() to authenticated;

-- Live updates on the bot page (RLS still applies to realtime).
alter publication supabase_realtime add table public.bot_status, public.bot_alerts;
