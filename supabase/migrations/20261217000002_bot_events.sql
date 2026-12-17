-- Bot events in the handover's normalised shape (trading-system chat, 2026-12-17).
-- Extends bot_alerts instead of replacing it, so callers using the 2026-12-11 shape keep working.
--
-- New optional fields per alert:
--   type           fine-grained id: trade.opened, trade.closed, bot.error, summary.daily,
--                  watchdog.price_stall, watchdog.calendar_alert, watchdog.calendar_info,
--                  watchdog.dropped_alert, watchdog.test, day.skip, pusher.online ...
--   source         bot | daily_summary | feed_watchdog | pusher
--   fields         small structured object (fx_day, trade_id, side, size, level, stop, r, ...)
--   telegram_text  the exact text Telegram got, when known
-- Also accepted: id (used as dedupe_key), ts (used as sent_at), severity "high" (stored as crit).
-- kind is derived from type when it is not sent.

alter table public.bot_alerts
  add column type text check (type is null or type ~ '^[a-z_]{2,20}(\.[a-z_]{2,30})?$'),
  add column source text check (source is null or source in ('bot', 'daily_summary', 'feed_watchdog', 'pusher')),
  add column fields jsonb check (fields is null or (jsonb_typeof(fields) = 'object' and pg_column_size(fields) <= 8192)),
  add column telegram_text text check (telegram_text is null or length(telegram_text) <= 4000);

create index bot_alerts_source_sent_idx on public.bot_alerts (source, sent_at desc);

-- Safety net: even if a sender slips, a Telegram bot token or API URL never gets stored.
create or replace function private.redact_secrets(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           regexp_replace(p, 'https?://api\.telegram\.org/\S*', '[redacted url]', 'gi'),
           '\m\d{6,12}:[A-Za-z0-9_-]{30,}', '[redacted token]', 'g')
$$;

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
      v_type := nullif(v_alert ->> 'type', '');
      v_kind := coalesce(nullif(v_alert ->> 'kind', ''), case
        when v_type = 'trade.opened' then 'trade_open'
        when v_type = 'trade.closed' then 'trade_close'
        when v_type like '%.error' then 'error'
        when v_type = 'summary.daily' then 'daily_summary'
        when v_type like 'watchdog.%' then 'watchdog'
        else 'info' end);
      v_sev := case coalesce(v_alert ->> 'severity', 'info') when 'high' then 'crit' else coalesce(v_alert ->> 'severity', 'info') end;

      insert into public.bot_alerts (sent_at, kind, severity, title, body, dedupe_key, type, source, fields, telegram_text)
      values (
        coalesce((v_alert ->> 'sent_at')::timestamptz, (v_alert ->> 'ts')::timestamptz, now()),
        v_kind,
        v_sev,
        left(private.redact_secrets(coalesce(v_alert ->> 'title', '(no title)')), 200),
        left(private.redact_secrets(v_alert ->> 'body'), 4000),
        left(coalesce(v_alert ->> 'dedupe_key', v_alert ->> 'id', md5(v_alert::text)), 200),
        v_type,
        nullif(v_alert ->> 'source', ''),
        case when jsonb_typeof(v_alert -> 'fields') = 'object' then v_alert -> 'fields' end,
        left(private.redact_secrets(v_alert ->> 'telegram_text'), 4000)
      )
      on conflict (dedupe_key) do nothing;
      if found then v_inserted := v_inserted + 1; end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'alerts_inserted', v_inserted);
end;
$$;

revoke all on function public.ingest_status(text, jsonb, jsonb) from public, authenticated;
grant execute on function public.ingest_status(text, jsonb, jsonb) to anon;
revoke all on function private.redact_secrets(text) from public, anon, authenticated;
