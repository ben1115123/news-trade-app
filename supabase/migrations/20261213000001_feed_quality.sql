-- Feed quality: tagging rules, noise filter and duplicate merging live in the database,
-- so they can be tuned with SQL (no function redeploy) and apply to every source.

create extension if not exists pg_trgm with schema extensions;

-- ---------- Rules (editable) ----------
create table private.news_tag_rules (
  category text not null check (category in ('cyber', 'nba')),
  tag      text not null,
  pattern  text not null,           -- PostgreSQL case-insensitive regex (~*), use \m \M for word boundaries
  primary key (category, tag)
);

create table private.news_noise_rules (
  category text not null check (category in ('cyber', 'nba')),
  label    text not null,
  pattern  text not null,           -- matched against the title only
  primary key (category, label)
);

insert into private.news_tag_rules (category, tag, pattern) values
  -- NBA
  ('nba', 'trade',     '\m(trade[sd]?|trading|acquir(e|es|ed|ing)|deal sends|swap|blockbuster)\M'),
  ('nba', 'injury',    '\m(injur(y|ies|ed)|out (for|indefinitely|at least)|sidelined|sprain(ed)?|strain(ed)?|torn|tear|acl|achilles|mri|fractur(e|ed)|day-to-day|questionable|ruled out|surgery|rehab|re-?evaluated|concussion|hamstring|knee|ankle|calf|thumb|cleared (for contact|to play)|return(s|ed|ing)? (from|to)|season debut|make[s]? .{0,20}debut)\M'),
  ('nba', 'result',    '\m(beat(s)?|def(eat|eats|eated)|rout(s|ed)?|top(s|ped)|edge(s|d)?|rall(y|ies|ied)|hold(s)? off|stun(s|ned)?|fall(s)? to|lose(s)? to|win(s)? over|roll(s)? (to|past)|recap|final score|takeaways from|\d{2,3}-\d{2,3} (win|loss|victory))\M'),
  ('nba', 'milestone', '\m(career[- ]high|season[- ]high|franchise[- ]record|record|historic|history|triple[- ]double|quadruple[- ]double|first since|all[- ]time|milestone|[4-7][0-9][- ]point|[4-7][0-9] points)\M'),
  ('nba', 'streak',    '\m(win(ning)? streak|losing streak|skid|straight (wins?|loss(es)?|games?)|(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(st|nd|rd|th)) straight|consecutive|snap(s|ped)?|(loss|win)(es)? in (\d+|seven|eight|nine|ten) games)\M'),
  ('nba', 'signing',   '\m(sign(s|ed|ing)?|re-sign(s|ed)?|extension|contract|waive[sd]?|buyout|free agen(t|cy)|two-way|10-day|agree[sd]? to)\M'),
  ('nba', 'rumor',     '\m(rumou?rs?|reportedly|sources|per sources|interest(ed)? in|monitoring|shams|eyeing|exploring|in talks|linked to)\M'),
  ('nba', 'league',    '\m(expansion|commissioner|adam silver|referees?|refs|last two minute|l2m|suspend(ed|s)?|suspension|fine[sd]?|gambling|cba|all-star|nba cup|draft lottery|investigation|charged|indicted|lawsuit|arrest(ed)?|power rankings|mvp)\M'),
  -- Cyber
  ('cyber', 'zero-day',   '\m(zero[- ]day|0[- ]day)\M'),
  ('cyber', 'ransomware', 'ransomware'),
  ('cyber', 'breach',     '\m(breach(es|ed)?|leak(s|ed)?|stolen|data theft|exposed|cyberattack|hack(ed|s)?|compromise[ds]?)\M'),
  ('cyber', 'cve',        'CVE-\d{4}-\d{4,}'),
  ('cyber', 'exploited',  '\m(actively exploited|exploited|in the wild|under attack|kev)\M'),
  ('cyber', 'vuln',       '\m(vulnerabilit(y|ies)|flaws?|bugs?|rce|remote code|code execution|privilege escalation|auth(entication)? bypass|unpatched)\M'),
  ('cyber', 'malware',    '\m(malware|botnet|trojan|stealer|infostealer|backdoor|rat|loader|spyware|worm|wiper|rootkit)\M'),
  ('cyber', 'phishing',   '\m(phishing|smishing|vishing|bec|business email compromise|scam(s|mers)?|fraud|social engineering)\M'),
  ('cyber', 'apt',        '\m(apt\d*|nation[- ]state|state[- ]sponsored|threat actors?|espionage|lazarus|china-nexus|chinese hackers|russian hackers|iranian hackers|north korean)\M'),
  ('cyber', 'patch',      '\m(patch(es|ed)?|security update|fixes|emergency update|patch tuesday)\M'),
  ('cyber', 'vendor',     '\m(withsecure|f-secure|palo alto|pan-os|globalprotect|cortex|prisma|proofpoint)\M'),
  ('cyber', 'legal',      '\m(arrest(ed|s)?|charged|sentenced|indicted|extradited|sanction(s|ed)?|fined|lawsuit|regulat(ion|or|ory)|law enforcement|takedown|seized|dismantled|pleads? guilty)\M'),
  ('cyber', 'ai',         '\m(ai|llm|llms|chatgpt|openai|agentic|copilot|gemini|claude|deepfake)\M');

insert into private.news_noise_rules (category, label, pattern) values
  ('nba', 'betting promos', '(promo code|bonus code|bonus bets|betting promos?|sportsbook|best bets|odds, picks|picks, odds|player picks|parlay|polymarket|kalshi|prizepicks|betr\M)'),
  ('nba', 'fantasy',        '(fantasy basketball|\mdfs\M|underdog fantasy)'),
  ('nba', 'video/threads',  '(game highlights|daily links|open thread|game thread|live discussion|preview & game thread)'),
  ('cyber', 'sponsored',    '(\mwebinar\M|\[sponsored\]|sponsored:|black friday|cyber monday deal)');

-- ---------- Columns ----------
alter table public.news_items add column if not exists duplicate_of bigint references public.news_items (id) on delete set null;
create index if not exists news_items_dup_idx on public.news_items (duplicate_of);
create index if not exists news_items_title_trgm_idx on public.news_items using gin (lower(title) extensions.gin_trgm_ops);

-- ---------- Functions ----------
create or replace function private.news_rule_tags(p_category text, p_text text)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(r.tag order by r.tag), '{}')
  from private.news_tag_rules r
  where r.category = p_category and p_text ~* r.pattern;
$$;

create or replace function private.news_is_noise(p_category text, p_title text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from private.news_noise_rules n where n.category = p_category and p_title ~* n.pattern);
$$;

-- Same story from another outlet within 36 h, title similarity >= 0.5 → returns the primary item's id.
create or replace function private.news_find_primary(p_id bigint, p_category text, p_source text, p_title text, p_published timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select x.id
  from public.news_items x
  where x.category = p_category
    and x.source <> p_source
    and x.duplicate_of is null
    and (p_id is null or x.id <> p_id)
    and x.published_at between p_published - interval '36 hours' and p_published + interval '36 hours'
    and extensions.similarity(lower(x.title), lower(p_title)) >= 0.5
  order by extensions.similarity(lower(x.title), lower(p_title)) desc, x.published_at
  limit 1;
$$;

create or replace function private.news_items_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_primary bigint;
begin
  if private.news_is_noise(new.category, new.title) then
    return null; -- drop silently
  end if;

  new.tags := array(
    select distinct t from unnest(coalesce(new.tags, '{}') ||
      private.news_rule_tags(new.category, new.title || ' ' || coalesce(new.summary, ''))) t
    order by t
  );

  -- Skip dedupe for rows that will be ignored as an existing URL
  if exists (select 1 from public.news_items where url = new.url) then
    return new;
  end if;

  v_primary := private.news_find_primary(null, new.category, new.source, new.title, new.published_at);
  if v_primary is not null then
    new.duplicate_of := v_primary;
    update public.news_items p
      set tags = array(select distinct t from unnest(p.tags || new.tags) t order by t)
      where p.id = v_primary;
  end if;
  return new;
end;
$$;

drop trigger if exists news_items_before_insert on public.news_items;
create trigger news_items_before_insert
  before insert on public.news_items
  for each row execute function private.news_items_before_insert();

-- ---------- Feed view: primaries only, with the other outlets that covered it ----------
create or replace view public.news_feed
with (security_invoker = true) as
select
  n.id, n.category, n.source, n.title, n.url, n.summary, n.image_url, n.tags, n.published_at,
  coalesce(d.sources, '{}') as also_sources,
  coalesce(d.urls, '{}')    as also_urls
from public.news_items n
left join lateral (
  select array_agg(x.source order by x.published_at) as sources,
         array_agg(x.url order by x.published_at)    as urls
  from public.news_items x
  where x.duplicate_of = n.id
) d on true
where n.duplicate_of is null;

grant select on public.news_feed to anon, authenticated;
