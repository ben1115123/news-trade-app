-- Answers to the trading-system chat's go-live questions (2026-12-17).
-- 1. Any sender name (lowercase word), not a fixed list: host_watchdog now, others later.
-- 2. One bad event is skipped and reported instead of failing the whole call.
-- 3. Empty telegram_text ("" for time exits) is stored as null.
-- 4. host.* events count as watchdog alerts; bot.warning as info-kind with its own severity.

alter table public.bot_alerts drop constraint bot_alerts_source_check;
alter table public.bot_alerts add constraint bot_alerts_source_check
  check (source is null or source ~ '^[a-z_]{2,30}$');

create or replace function public.ingest_status(
  p_token  text,
  p_status jsonb default null,
  p_alerts jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_inserted int := 0;
  v_rejected jsonb := '[]'::jsonb;
  v_alert jsonb;
  v_type text;
  v_kind text;
  v_sev text;
begin
  if p_token is null or length(p_token) < 32 then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  update private.ingest_tokens set last_used_at = now() where token_sha256 = v_hash;
  if not found then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  if p_status is not null then
    if pg_column_size(p_status) > 65536 then
      raise exception 'status payload too large';
    end if;
    insert into public.bot_status (captured_at, payload)
    values (coalesce((p_status ->> 'generated_at')::timestamptz, now()), p_status);
  end if;

  if jsonb_typeof(p_alerts) = 'array' then
    if jsonb_array_length(p_alerts) > 50 then
      raise exception 'too many alerts in one call (max 50)';
    end if;
    for v_alert in select * from jsonb_array_elements(p_alerts) loop
      begin
        v_type := nullif(v_alert ->> 'type', '');
        v_kind := coalesce(nullif(v_alert ->> 'kind', ''), case
          when v_type = 'trade.opened' then 'trade_open'
          when v_type = 'trade.closed' then 'trade_close'
          when v_type like '%.error' then 'error'
          when v_type = 'summary.daily' then 'daily_summary'
          when v_type like 'watchdog.%' or v_type like 'host.%' then 'watchdog'
          else 'info' end);
        v_sev := case coalesce(v_alert ->> 'severity', 'info') when 'high' then 'crit' else coalesce(v_alert ->> 'severity', 'info') end;

        insert into public.bot_alerts (sent_at, kind, severity, title, body, dedupe_key, type, source, fields, telegram_text)
        values (
          coalesce((v_alert ->> 'sent_at')::timestamptz, (v_alert ->> 'ts')::timestamptz, now()),
          v_kind,
          v_sev,
          left(private.redact_secrets(coalesce(nullif(v_alert ->> 'title', ''), '(no title)')), 200),
          left(private.redact_secrets(nullif(v_alert ->> 'body', '')), 4000),
          left(coalesce(v_alert ->> 'dedupe_key', v_alert ->> 'id', md5(v_alert::text)), 200),
          v_type,
          nullif(v_alert ->> 'source', ''),
          case when jsonb_typeof(v_alert -> 'fields') = 'object' then v_alert -> 'fields' end,
          left(private.redact_secrets(nullif(v_alert ->> 'telegram_text', '')), 4000)
        )
        on conflict (dedupe_key) do nothing;
        if found then v_inserted := v_inserted + 1; end if;
      exception when others then
        -- Skip this one event, keep the rest; tell the caller which and why (no payload echoed).
        v_rejected := v_rejected || jsonb_build_object('id', left(coalesce(v_alert ->> 'id', v_alert ->> 'dedupe_key', '?'), 200), 'error', left(sqlerrm, 200));
      end;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'alerts_inserted', v_inserted, 'alerts_rejected', v_rejected);
end;
$$;

revoke all on function public.ingest_status(text, jsonb, jsonb) from public, authenticated;
grant execute on function public.ingest_status(text, jsonb, jsonb) to anon;
