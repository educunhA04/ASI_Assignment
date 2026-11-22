-- 0004 — make the seeded environment actually usable.
--
-- Two production-affecting fixes discovered while writing the E2E tests:
--
-- 1. Seed users (jane, priya, david, marco) were inserted straight into
--    auth.users with NULL token columns. GoTrue scans those columns as Go
--    strings and fails with "Database error querying schema", so none of the
--    seeded accounts could log in. Backfill the empty strings GoTrue expects.
--
-- 2. Asset submission uploads the file to a Storage bucket named "assets"
--    that was never created, so every submission failed with "Bucket not
--    found". Create the bucket (public, for getPublicUrl) and its policies.

-- 1) Repair seeded auth users ------------------------------------------------
update auth.users set
  confirmation_token         = coalesce(confirmation_token, ''),
  recovery_token             = coalesce(recovery_token, ''),
  email_change               = coalesce(email_change, ''),
  email_change_token_new     = coalesce(email_change_token_new, ''),
  email_change_token_current = coalesce(email_change_token_current, ''),
  phone_change               = coalesce(phone_change, ''),
  phone_change_token         = coalesce(phone_change_token, ''),
  reauthentication_token     = coalesce(reauthentication_token, '')
where email_change is null or email_change_token_new is null;

-- 2) Storage bucket for asset files -----------------------------------------
insert into storage.buckets (id, name, public)
values ('assets', 'assets', true)
on conflict (id) do update set public = true;

drop policy if exists "assets_auth_insert" on storage.objects;
create policy "assets_auth_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'assets');

drop policy if exists "assets_auth_update" on storage.objects;
create policy "assets_auth_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'assets');

drop policy if exists "assets_public_select" on storage.objects;
create policy "assets_public_select" on storage.objects
  for select to public
  using (bucket_id = 'assets');
