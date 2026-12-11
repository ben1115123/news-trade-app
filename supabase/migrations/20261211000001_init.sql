-- news-trade-app: initial schema
-- Public news (cyber + NBA), NBA snapshots, private bot status behind an email allowlist.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- News ----------
create table public.news_items (
  id           bigint generated always as identity primary key,
  category     text not null check (category in ('cyber', 'nba')),
  source       text not null,
  title        text not null,
  url          text not null unique,
  summary      text,
  image_url    text,
  tags         text[] not null default '{}',
  published_at timestamptz not null default now(),
  fetched_at   timestamptz not null default now()
);
create index news_items_cat_pub_idx on public.news_items (category, published_at desc);
create index news_items_tags_idx on public.news_items using gin (tags);

alter table public.news_items enable row level security;
create policy "news readable by everyone" on public.news_items
  for select to anon, authenticated using (true);

-- NBA scoreboard / standings, stored as one trimmed JSON document per kind
create table public.nba_snapshot (
  kind       text primary key check (kind in ('scoreboard', 'standings')),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.nba_snapshot enable row level security;
create policy "nba snapshot readable by everyone" on public.nba_snapshot
  for select to anon, authenticated using (true);

-- Saved articles, per user
create table public.news_saved (
  user_id    uuid not null references auth.users (id) on delete cascade default auth.uid(),
  item_id    bigint not null references public.news_items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index news_saved_item_idx on public.news_saved (item_id);
alter table public.news_saved enable row level security;
create policy "own saved: select" on public.news_saved
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own saved: insert" on public.news_saved
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own saved: delete" on public.news_saved
  for delete to authenticated using ((select auth.uid()) = user_id);

-- ---------- Private: bot status ----------
-- Only emails listed here can read bot data. Managed by SQL, never from the app.
create table public.allowed_users (
  email text primary key
);
alter table public.allowed_users enable row level security;
-- no policies: invisible to anon/authenticated

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.is_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.allowed_users a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
grant usage on schema private to authenticated;
grant execute on function private.is_allowed() to authenticated;

create table public.bot_status (
  id          bigint generated always as identity primary key,
  captured_at timestamptz not null,
  payload     jsonb not null,
  received_at timestamptz not null default now()
);
create index bot_status_captured_idx on public.bot_status (captured_at desc);
alter table public.bot_status enable row level security;
create policy "bot status: allowlisted read" on public.bot_status
  for select to authenticated using ((select private.is_allowed()));

create table public.bot_alerts (
  id          bigint generated always as identity primary key,
  sent_at     timestamptz not null,
  kind        text not null check (kind in ('trade_open', 'trade_close', 'error', 'daily_summary', 'watchdog', 'info')),
  severity    text not null default 'info' check (severity in ('info', 'warn', 'crit')),
  title       text not null,
  body        text,
  dedupe_key  text not null unique,
  received_at timestamptz not null default now()
);
create index bot_alerts_sent_idx on public.bot_alerts (sent_at desc);
alter table public.bot_alerts enable row level security;
create policy "bot alerts: allowlisted read" on public.bot_alerts
  for select to authenticated using ((select private.is_allowed()));

-- Ingest token: only its SHA-256 hash is stored. The token itself lives on the VPS (chmod 600).
create table private.ingest_tokens (
  token_sha256 text primary key,
  label        text not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

-- The VPS calls this via POST /rest/v1/rpc/ingest_status with the publishable key.
-- It can only append status rows and alerts; it cannot read or delete anything.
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
      insert into public.bot_alerts (sent_at, kind, severity, title, body, dedupe_key)
      values (
        coalesce((v_alert ->> 'sent_at')::timestamptz, now()),
        coalesce(v_alert ->> 'kind', 'info'),
        coalesce(v_alert ->> 'severity', 'info'),
        left(coalesce(v_alert ->> 'title', '(no title)'), 200),
        left(v_alert ->> 'body', 4000),
        coalesce(v_alert ->> 'dedupe_key', md5(v_alert::text))
      )
      on conflict (dedupe_key) do nothing;
      if found then v_inserted := v_inserted + 1; end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'alerts_inserted', v_inserted);
end;
$$;
revoke all on function public.ingest_status(text, jsonb, jsonb) from public;
grant execute on function public.ingest_status(text, jsonb, jsonb) to anon, authenticated;

-- ---------- Housekeeping ----------
select cron.schedule('prune-bot-status', '17 3 * * *',
  $$delete from public.bot_status where captured_at < now() - interval '14 days'$$);
select cron.schedule('prune-bot-alerts', '19 3 * * *',
  $$delete from public.bot_alerts where sent_at < now() - interval '180 days'$$);
select cron.schedule('prune-news', '21 3 * * *',
  $$delete from public.news_items n where published_at < now() - interval '45 days'
      and not exists (select 1 from public.news_saved s where s.item_id = n.id)$$);
