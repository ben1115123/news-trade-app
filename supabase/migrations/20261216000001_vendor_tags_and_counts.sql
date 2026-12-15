-- Per-vendor tags for the "Your vendors" tiles (the umbrella 'vendor' tag stays).
insert into private.news_tag_rules (category, tag, pattern) values
  ('cyber', 'withsecure', '\m(withsecure|f-secure)\M'),
  ('cyber', 'paloalto',   '\m(palo alto|pan-os|globalprotect|cortex xdr|cortex xsoar|prisma)\M'),
  ('cyber', 'proofpoint', '\mproofpoint\M')
on conflict (category, tag) do update set pattern = excluded.pattern;

update public.news_items n
set tags = array(
  select distinct t from unnest(n.tags || private.news_rule_tags(n.category, n.title || ' ' || coalesce(n.summary, ''))) t
  order by t
)
where n.category = 'cyber';

-- Tag counts for the filter chips, over the merged feed (duplicates count once).
create or replace function public.news_tag_counts(p_category text, p_since timestamptz default now() - interval '7 days')
returns table (tag text, n bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select '_all'::text, count(*) from public.news_feed f
   where f.category = p_category and f.published_at >= p_since
  union all
  select t, count(*) from public.news_feed f, unnest(f.tags) t
   where f.category = p_category and f.published_at >= p_since
   group by t;
$$;
grant execute on function public.news_tag_counts(text, timestamptz) to anon, authenticated;
