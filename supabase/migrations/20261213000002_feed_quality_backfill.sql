-- One-off backfill for items fetched before the feed-quality rules existed.
-- 1) drop noise (unless saved)
delete from public.news_items n
where private.news_is_noise(n.category, n.title)
  and not exists (select 1 from public.news_saved s where s.item_id = n.id);

-- 2) re-tag (keeps existing tags, adds rule tags)
update public.news_items n
set tags = array(
  select distinct t from unnest(n.tags || private.news_rule_tags(n.category, n.title || ' ' || coalesce(n.summary, ''))) t
  order by t
);

-- 3) merge duplicates, oldest first so the first outlet to publish becomes the primary
do $$
declare
  r record;
  v_primary bigint;
begin
  for r in select id, category, source, title, published_at, tags from public.news_items order by published_at, id loop
    v_primary := private.news_find_primary(r.id, r.category, r.source, r.title, r.published_at);
    -- only attach to an item published no later than this one (keeps the earliest as primary)
    if v_primary is not null and (select published_at from public.news_items where id = v_primary) <= r.published_at then
      update public.news_items set duplicate_of = v_primary where id = r.id;
      update public.news_items p set tags = array(select distinct t from unnest(p.tags || r.tags) t order by t)
        where p.id = v_primary;
    end if;
  end loop;
end $$;
