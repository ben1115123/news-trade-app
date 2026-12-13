-- Tuning after the first spot-check (2026-12-13)
update private.news_tag_rules set pattern =
  '\m(injur(y|ies|ed)|out (for|indefinitely|at least)|sidelined|sprain(ed)?|strain(ed)?|torn|tear|acl|achilles|mri|fractur(e|ed)|broken|day-to-day|questionable|ruled out|surgery|rehab|re-?evaluated|concussion|hamstring|knee|ankle|calf|thumb|cleared (for contact|to play)|back from injury|return(s|ed|ing)? from (injury|.{0,25}(injury|absence|surgery))|season debut|make[s]? .{0,20}debut)\M'
  where category = 'nba' and tag = 'injury';

update private.news_tag_rules set pattern =
  '\m(career[- ]high|season[- ]high|franchise[- ]record|(nba|league|franchise|team) record|sets? .{0,20}record|record-setting|makes history|history-making|in (nba|league|franchise|team) history|triple[- ]double|quadruple[- ]double|first since|all[- ]time|milestone|[4-7][0-9][- ]point|[4-7][0-9] points)\M'
  where category = 'nba' and tag = 'milestone';

update private.news_noise_rules set pattern =
  '(promo code|bonus code|bonus bets|betting promos?|betting tips|sportsbook|best bets|odds, picks|picks, odds|player picks|expert picks|parlay|polymarket|kalshi|prizepicks|betr\M)'
  where category = 'nba' and label = 'betting promos';

-- Recompute tags from the current rules (KEV keeps its structural tags)
update public.news_items n
set tags = array(
  select distinct t from unnest(
    private.news_rule_tags(n.category, n.title || ' ' || coalesce(n.summary, ''))
    || case when n.source = 'CISA KEV' then array['kev', 'exploited', 'cve'] else '{}'::text[] end
  ) t order by t
);
-- Primaries inherit their duplicates' tags
update public.news_items p
set tags = array(select distinct t from unnest(p.tags || coalesce(
  (select array_agg(distinct x) from public.news_items d, unnest(d.tags) x where d.duplicate_of = p.id), '{}')) t order by t)
where exists (select 1 from public.news_items d where d.duplicate_of = p.id);

delete from public.news_items n
where private.news_is_noise(n.category, n.title)
  and not exists (select 1 from public.news_saved s where s.item_id = n.id);
