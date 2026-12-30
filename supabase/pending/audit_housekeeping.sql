-- NOT APPLIED. Proposed by the 30 Dec 2026 audit; waiting for Ben's OK.
-- When approved: apply it, then move this file to supabase/migrations/.

-- 1. pg_cron keeps every run forever (6,600 rows a day; 98 MB of the 130 MB database after 19 days).
--    Each day, delete run records older than three days. Only the scheduler's own log is touched.
select cron.schedule(
  'prune-cron-history', '27 3 * * *',
  $$delete from cron.job_run_details where start_time < now() - interval '3 days'$$
);

-- 2. The app only reads these. Row rules already refuse writes; take the unused rights away as well,
--    so one mistaken policy later can't open them up. No data changes.
revoke all on public.news_items, public.news_feed, public.nba_snapshot, public.feed_health from anon, authenticated;
grant select on public.news_items, public.news_feed, public.nba_snapshot, public.feed_health to anon, authenticated;
revoke all on public.bot_status, public.bot_alerts from anon, authenticated;
grant select on public.bot_status, public.bot_alerts to authenticated;
revoke all on public.news_saved from anon, authenticated;
grant select, insert, delete on public.news_saved to authenticated;
revoke all on public.allowed_users from anon, authenticated;
revoke all on sequence public.news_items_id_seq, public.bot_status_id_seq, public.bot_alerts_id_seq from anon, authenticated;

-- 3. Work out the signed-in user once per query, not once per row.
alter policy owner on public.push_subscriptions
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select private.is_allowed()));

-- 4. Never used: duplicate matching calls similarity(), which can't use this kind of index.
--    It only slows each news save (1.1 MB).
drop index if exists public.news_items_title_trgm_idx;
