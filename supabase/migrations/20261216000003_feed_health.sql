-- Per-source fetch health. Each fetcher records every run; the app shows a banner when a
-- source has failed 3 runs in a row. Contains no secrets (source name + short error text).
create table if not exists public.feed_health (
  source      text primary key,
  category    text not null check (category in ('cyber', 'nba')),
  last_run    timestamptz not null default now(),
  last_ok     timestamptz,
  fail_streak int not null default 0,
  last_error  text,
  last_count  int
);
alter table public.feed_health enable row level security;
create policy "feed health is readable" on public.feed_health for select to anon, authenticated using (true);

create or replace function public.record_feed_run(p_source text, p_category text, p_ok boolean, p_error text default null, p_count int default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.feed_health as f (source, category, last_run, last_ok, fail_streak, last_error, last_count)
  values (p_source, p_category, now(), case when p_ok then now() end, case when p_ok then 0 else 1 end,
          case when p_ok then null else left(p_error, 200) end, p_count)
  on conflict (source) do update set
    category    = excluded.category,
    last_run    = now(),
    last_ok     = case when p_ok then now() else f.last_ok end,
    fail_streak = case when p_ok then 0 else f.fail_streak + 1 end,
    last_error  = case when p_ok then f.last_error else left(p_error, 200) end,
    last_count  = coalesce(p_count, f.last_count);
$$;
revoke all on function public.record_feed_run(text, text, boolean, text, int) from public, anon, authenticated;
grant execute on function public.record_feed_run(text, text, boolean, text, int) to service_role;
