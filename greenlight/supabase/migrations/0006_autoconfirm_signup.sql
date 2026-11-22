-- 0006 — auto-confirm new signups.
--
-- This product is for an internal marketing team seeded with fictitious
-- accounts, and invitees must be able to sign in immediately with made-up
-- emails. Instead of relying on a dashboard "Confirm email = off" setting
-- (which is not present in all Supabase console versions), we confirm every
-- new auth user at insert time. With email_confirmed_at set, signUp returns a
-- session right away, so the invite flow's accept_invite runs as the new user.
create or replace function public.greenlight_autoconfirm()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.email_confirmed_at is null then
    new.email_confirmed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists greenlight_autoconfirm on auth.users;
create trigger greenlight_autoconfirm
  before insert on auth.users
  for each row execute function public.greenlight_autoconfirm();
