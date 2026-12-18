-- Only allowlisted emails can create an account (Ben, 2026-12-18). Strangers could never see bot
-- data (RLS + allowlist), but now they can't even sign up. Existing accounts are untouched.
create or replace function private.only_allowlisted_signups()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or not exists (select 1 from public.allowed_users a where lower(a.email) = lower(new.email)) then
    raise exception 'signups are closed' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.only_allowlisted_signups() from public, anon, authenticated;

create trigger only_allowlisted_signups
  before insert on auth.users
  for each row execute function private.only_allowlisted_signups();
