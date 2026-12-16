-- Live scores: while a game is in progress (or within 30 minutes of tip-off), refresh the
-- scoreboard every 15 seconds. Outside those windows the job does nothing.
-- The app subscribes to nba_snapshot over Realtime, so changes appear on screen right away.

create or replace function private.nba_live_window()
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.nba_snapshot s,
         jsonb_array_elements(coalesce(s.data -> 'yesterday' -> 'games', '[]') || coalesce(s.data -> 'today' -> 'games', '[]')) g
    where s.kind = 'scoreboard'
      and (
        g ->> 'state' = 'in'
        or (g ->> 'state' = 'pre' and (g ->> 'date')::timestamptz between now() - interval '3 hours' and now() + interval '30 minutes')
      )
  );
$$;

alter publication supabase_realtime add table public.nba_snapshot;

select cron.schedule(
  'fetch-nba-live',
  '15 seconds',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/fetch-nba?mode=live',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'anon_key')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 12000
  )
  where private.nba_live_window();
  $job$
);
