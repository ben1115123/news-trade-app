-- Advisor follow-ups.
-- ingest_status is meant to be callable by anon (the VPS has no user login; it is token-gated
-- inside the function). Signed-in app users have no reason to call it.
revoke execute on function public.ingest_status(text, jsonb, jsonb) from authenticated;

-- pg_net was created in public; recreate it in the extensions schema (its API stays in schema "net").
drop extension if exists pg_net;
create extension pg_net with schema extensions;

-- allowed_users intentionally has RLS with no policies: invisible to every API role.
comment on table public.allowed_users is 'Emails allowed to read bot data. No RLS policies on purpose; manage via SQL only.';
