-- "Server silent" alert (Ben, 2026-12-23). Runs here, not on the VPS, so it still works when the
-- VPS is the thing that died. Every 2 min:
--   newest bot_status row received > 10 min ago -> ONE pusher.stale alert (crit) per outage
--   snapshots arriving again                    -> ONE pusher.recovered alert (info)
-- The bot_alerts_push trigger sends both to the phone.
--
-- No state table: the outage is keyed on the last snapshot's id, which cannot change while the
-- server is silent, and the recovery on the stale alert's id. dedupe_key makes both once-only.
-- Age uses received_at (this database's clock), so a wrong VPS clock can't cause or hide an alert.
--
-- p_now / p_test are for testing only: pretend it is later, and label the rows as a test.
create or replace function private.check_server_silent(p_now timestamptz default now(), p_test boolean default false)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_last   record;
  v_open   record;
  v_strats jsonb;
  v_pos    text;
  v_state  text;
  v_first  timestamptz;
  v_n      int;
  v_done   int := 0;
begin
  select id, received_at, payload into v_last from public.bot_status order by id desc limit 1;
  if not found then return 'no snapshots'; end if;

  -- Schema 2 has strategies[]; schema 1 is a single top-level strategy.
  v_strats := case when jsonb_typeof(v_last.payload -> 'strategies') = 'array' then v_last.payload -> 'strategies'
                   else jsonb_build_array(jsonb_build_object('name', 'USDJPY v2', 'today', v_last.payload -> 'today')) end;
  select
    string_agg(x.name || ' was ' || x.state || coalesce(' (' || nullif(concat_ws(', ', x.t ->> 'side',
      'entry ' || (x.t ->> 'entry'), 'stop ' || (x.t ->> 'stop')), '') || ')', ''), '; ')
      filter (where x.state in ('IN POSITION', 'EXITING')),
    string_agg(x.name || ' ' || x.state, '; ')
  into v_pos, v_state
  from (
    select coalesce(s ->> 'name', s ->> 'id', 'Strategy') as name, s -> 'today' as t,
           replace(upper(s -> 'today' ->> 'state'), '_', ' ') as state
    from jsonb_array_elements(v_strats) s
  ) x;

  if v_last.received_at < p_now - interval '10 minutes' then
    insert into public.bot_alerts (sent_at, kind, severity, type, source, title, body, dedupe_key, fields)
    values (
      now(), 'watchdog', 'crit', 'pusher.stale', 'supabase',
      case when p_test then 'TEST: server silent' else 'Server silent' end,
      case when p_test then 'TEST, ignore. ' else '' end
        || coalesce(v_pos || '. ', '')
        || 'No status from the VPS since ' || to_char(v_last.received_at at time zone 'Asia/Kuala_Lumpur', 'HH24:MI')
        || ' KL, ' || floor(extract(epoch from p_now - v_last.received_at) / 60)::int || ' min ago.'
        || case when v_pos is null and v_state is not null then ' Last state: ' || v_state || '.' else '' end,
      case when p_test then 'test:' else '' end || 'pusher.stale:' || v_last.id,
      jsonb_build_object('key', 'pusher:server', 'last_status_id', v_last.id,
                         'last_received_at', v_last.received_at, 'in_position', v_pos is not null, 'test', p_test)
    )
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count;
    return case when v_n = 1 then 'stale: alerted' else 'stale: already alerted' end;
  end if;

  for v_open in
    select a.id, a.fields from public.bot_alerts a
    where a.type = 'pusher.stale'
      and not exists (select 1 from public.bot_alerts r where r.dedupe_key = 'pusher.recovered:' || a.id)
    order by a.id
  loop
    select min(s.received_at) into v_first from public.bot_status s where s.id > (v_open.fields ->> 'last_status_id')::bigint;
    insert into public.bot_alerts (sent_at, kind, severity, type, source, title, body, dedupe_key, fields)
    values (
      now(), 'watchdog', 'info', 'pusher.recovered', 'supabase',
      case when (v_open.fields ->> 'test')::boolean then 'TEST: server back to normal' else 'Server back to normal' end,
      case when (v_open.fields ->> 'test')::boolean then 'TEST, ignore. ' else '' end
        || 'Status is arriving again'
        || coalesce(' after ' || round(extract(epoch from v_first - (v_open.fields ->> 'last_received_at')::timestamptz) / 60)::int || ' min of silence', '')
        || '.' || coalesce(' Now: ' || v_state || '.', ''),
      'pusher.recovered:' || v_open.id,
      jsonb_build_object('key', 'pusher:server', 'stale_alert_id', v_open.id, 'test', coalesce((v_open.fields ->> 'test')::boolean, false))
    )
    on conflict (dedupe_key) do nothing;
    v_done := v_done + 1;
  end loop;
  return case when v_done > 0 then 'recovered' else 'ok' end;
end;
$$;
revoke all on function private.check_server_silent(timestamptz, boolean) from public, anon, authenticated;

select cron.schedule('check-server-silent', '*/2 * * * *', 'select private.check_server_silent()');
