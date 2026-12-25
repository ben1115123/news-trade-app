-- FX holidays (Ben, 2026-12-25): 25 Dec and 1 Jan. "No prices" alerts sent while the market is shut
-- stay in the feed but don't notify the phone. Server, container and other bot alerts still do.
-- Keep in step with web/src/lib/marketHours.ts and isHolidayNoise() in web/src/lib/botEvents.ts.

-- Closed from 22:00Z the evening before to 23:00Z on the day (Sunday 23:00Z if the day is a Friday).
create or replace function private.fx_holiday(p timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select exists (
    select 1
    from (select extract(year from p at time zone 'UTC')::int as y) k,
         lateral (values (make_timestamptz(k.y, 12, 25, 0, 0, 0, 'UTC')),
                         (make_timestamptz(k.y, 1, 1, 0, 0, 0, 'UTC')),
                         (make_timestamptz(k.y + 1, 1, 1, 0, 0, 0, 'UTC'))) v(d)
    where p >= v.d - interval '2 hours'
      and p < v.d + case when extract(dow from v.d at time zone 'UTC') = 5 then interval '71 hours' else interval '23 hours' end
  )
$$;

create or replace function private.is_holiday_noise(p_type text, p_text text, p_at timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(private.fx_holiday(p_at) and case p_type
    when 'watchdog.price_stall'  then true
    when 'host.heartbeat_stale'  then p_text ~* 'candle_stream'
    when 'bot.error'             then p_text ~* 'NOT on the price stream'
                                   or p_text ~* 'instrument MISMATCH: marketStatus ''[A-Z_]+'' != ''TRADEABLE''\s*$'
    else false end, false)
$$;
revoke all on function private.fx_holiday(timestamptz) from public, anon, authenticated;
revoke all on function private.is_holiday_noise(text, text, timestamptz) from public, anon, authenticated;

create or replace function private.push_new_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_token text;
begin
  if new.sent_at < now() - interval '30 minutes' then
    return new;                               -- old news (backfill): no buzz
  end if;
  if private.is_holiday_noise(new.type, concat_ws(' ', new.title, new.body), new.sent_at) then
    return new;                               -- no prices on a market holiday: feed only
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select hook_token into v_token from public.push_config where id = 1;
  if v_url is null or v_token is null then
    return new;                               -- not set up yet (no device has subscribed)
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/bot-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-token', v_token),
    body := jsonb_build_object('action', 'alert', 'id', new.id),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  raise warning 'push_new_alert: %', sqlerrm;
  return new;
end;
$$;

-- Self-check: a wrong answer aborts the whole migration.
do $$
declare r record;
begin
  for r in select * from (values
    ('2026-12-24 21:59Z'::timestamptz, false), ('2026-12-24 22:00Z', true), ('2026-12-25 03:00Z', true),
    ('2026-12-26 12:00Z', true),  ('2026-12-27 22:59Z', true),  ('2026-12-27 23:00Z', false),
    ('2026-12-31 21:59Z', false), ('2026-12-31 22:00Z', true),  ('2027-01-01 12:00Z', true),
    ('2027-01-03 22:59Z', true),  ('2027-01-03 23:00Z', false), ('2027-06-15 12:00Z', false),
    ('2028-12-25 22:59Z', true),  ('2028-12-25 23:00Z', false)) t(at, want)
  loop
    if private.fx_holiday(r.at) <> r.want then raise exception 'fx_holiday wrong at %', r.at; end if;
  end loop;
  for r in select * from (values
    ('host.heartbeat_stale', 'Host watchdog: stale_candle_stream 💀 CANDLE_STREAM STALE — last heartbeat 210 min ago', true),
    ('host.heartbeat_stale', 'Host watchdog: stale_signal_loop SIGNAL_LOOP STALE — last heartbeat 40 min ago', false),
    ('bot.error', 'asian_demo ERROR 2026-12-25: instrument MISMATCH: marketStatus ''EDITS_ONLY'' != ''TRADEABLE''', true),
    ('bot.error', 'asian_demo ERROR 2026-12-25: instrument MISMATCH: contractSize ''1'' != ''10''', false),
    ('bot.error', 'asian_demo ERROR 2026-12-25 day start in DEMO: USDJPY NOT on the price stream -- stream', true),
    ('bot.error', 'NO FILL RECORD: trades id=1076', false),
    ('watchdog.price_stall', 'US500: STREAM STALE', true),
    ('pusher.stale', 'Server silent', false), ('host.container_down', 'BOT CONTAINER DOWN', false),
    ('trade.closed', 'Closed USDJPY', false)) t(ty, tx, want)
  loop
    if private.is_holiday_noise(r.ty, r.tx, '2026-12-25 03:00Z') <> r.want then raise exception 'noise rule wrong for % / %', r.ty, r.tx; end if;
    if private.is_holiday_noise(r.ty, r.tx, '2026-12-23 03:00Z') then raise exception 'quieted on a normal day: %', r.ty; end if;
  end loop;
end $$;
