-- Defence in depth (pusher go-live condition A1): the public key gets no table rights at all on
-- the bot tables, the allowlist or saved stories. RLS already returned nothing; now the request
-- is refused outright. Signed-in access (authenticated + RLS) is unchanged.
revoke all on public.bot_status, public.bot_alerts, public.allowed_users, public.news_saved from anon;
