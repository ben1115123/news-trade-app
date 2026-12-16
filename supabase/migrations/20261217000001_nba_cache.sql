-- Cache for the nba-data edge function (any date's scoreboard, a game's box score, a team page).
-- Only the function (service role) reads and writes it; the app goes through the function.
create table if not exists private.nba_cache (
  key        text primary key,
  data       jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists nba_cache_expires on private.nba_cache (expires_at);
grant usage on schema private to service_role;
grant select, insert, update, delete on private.nba_cache to service_role;

-- Keep it small: drop entries that expired more than a day ago, nightly.
select cron.schedule('prune-nba-cache', '17 19 * * *', $$delete from private.nba_cache where expires_at < now() - interval '1 day'$$);

-- The function reads/writes through these (security definer, service_role only), so the private
-- schema never needs to be exposed over the API.
create or replace function public.nba_cache_get(p_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select data from private.nba_cache where key = p_key and expires_at > now()
$$;
create or replace function public.nba_cache_put(p_key text, p_data jsonb, p_ttl_seconds int)
returns void language sql security definer set search_path = '' as $$
  insert into private.nba_cache (key, data, fetched_at, expires_at)
  values (p_key, p_data, now(), now() + make_interval(secs => p_ttl_seconds))
  on conflict (key) do update set data = excluded.data, fetched_at = now(), expires_at = excluded.expires_at
$$;
revoke all on function public.nba_cache_get(text) from public, anon, authenticated;
revoke all on function public.nba_cache_put(text, jsonb, int) from public, anon, authenticated;
grant execute on function public.nba_cache_get(text) to service_role;
grant execute on function public.nba_cache_put(text, jsonb, int) to service_role;
