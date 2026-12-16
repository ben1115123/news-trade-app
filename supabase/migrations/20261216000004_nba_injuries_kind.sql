-- Allow the league injury list as a third snapshot kind.
alter table public.nba_snapshot drop constraint if exists nba_snapshot_kind_check;
alter table public.nba_snapshot add constraint nba_snapshot_kind_check check (kind in ('scoreboard', 'standings', 'injuries'));
