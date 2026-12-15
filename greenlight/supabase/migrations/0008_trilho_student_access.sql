-- 0008 — Trilho student access (access links + student accounts + student RLS).
--
-- A student opens Greenlight through a short-lived access link that Trilho
-- requests over the API (POST /api/v1/review-requests/{id}/access-links). The
-- link signs them in as a Greenlight account created for them by the
-- integration. This migration adds:
--   1. users.source / users.external_user_id, marking integration-created
--      student accounts (null for every other account), one account per
--      (source, external_user_id);
--   2. trilho_access_links (SHA-256 token hash only, 15-min expiry enforced by
--      the API), RLS-locked with NO policies like the other integration tables;
--   3. SECURITY DEFINER helpers that answer "is the caller a Trilho student?"
--      and "does the caller own this asset / version / approval instance?";
--   4. RESTRICTIVE policies. Postgres ANDs restrictive policies with the
--      existing permissive ones, and every one here has the shape
--      `not is_trilho_student() or <own rows>`, so for every non-student it is
--      `true` and their access is exactly what it was before this migration.
-- audit_events is not modified (only a restrictive policy is added on it).
--
-- Write-only: applied by hand to the development Supabase project.
--
-- Manual checks (run in the SQL editor after applying; replace the UUIDs):
--   -- impersonate the student
--   begin;
--   set local role authenticated;
--   select set_config('request.jwt.claims', '{"sub":"<student uuid>","role":"authenticated"}', true);
--   select count(*) from public.assets;            -- only their Trilho asset(s)
--   select count(*) from public.asset_versions;    -- only versions of those assets
--   select count(*) from public.comments;          -- only comments on those versions
--   select count(*) from public.campaigns;         -- 0
--   select count(*) from public.audit_events;      -- 0
--   select count(*) from public.invites;           -- 0
--   select count(*) from public.approval_paths;    -- 1 (Trilho — document review)
--   select count(*) from public.users;             -- 1 (themselves)
--   insert into public.comments (asset_version_id, author_id, body)
--     values ('<own version uuid>', '<student uuid>', 'x');               -- fails (RLS)
--   update public.assets set name = name where id = '<other asset uuid>'; -- 0 rows
--   rollback;
--   -- repeat with a marketing_lead / reviewer / creator sub: counts must equal
--   -- the counts from before 0008 was applied.

-- 1) Student accounts on public.users -------------------------------------------
alter table public.users add column if not exists source text;
alter table public.users add column if not exists external_user_id text;

alter table public.users drop constraint if exists users_source_check;
alter table public.users add constraint users_source_check
  check (source is null or source = 'trilho');

alter table public.users drop constraint if exists users_source_external_id_check;
alter table public.users add constraint users_source_external_id_check
  check ((source is null) = (external_user_id is null));

create unique index if not exists users_source_external_user_id
  on public.users (source, external_user_id)
  where source is not null;

-- 2) Access links -----------------------------------------------------------------
create table if not exists public.trilho_access_links (
  id                uuid primary key default gen_random_uuid(),
  review_request_id uuid not null references public.trilho_review_requests(id) on delete cascade,
  -- SHA-256 hex of the raw token; the raw token is never stored
  token_hash        text not null unique check (char_length(token_hash) = 64),
  expires_at        timestamptz not null,
  created_at        timestamptz not null default now()
);

create index if not exists trilho_access_links_expires_at on public.trilho_access_links (expires_at);
create index if not exists trilho_access_links_review_request on public.trilho_access_links (review_request_id);

alter table public.trilho_access_links enable row level security;
revoke all on table public.trilho_access_links from anon, authenticated;

-- 3) Helpers (SECURITY DEFINER: they read users / trilho_review_requests, which
--    the caller cannot read, and avoid recursive RLS evaluation) ------------------
create or replace function public.is_trilho_student()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid() and u.source = 'trilho'
  );
$$;

create or replace function public.trilho_student_owns_asset(p_asset_id uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.trilho_review_requests r
    join public.users u
      on u.source = r.client_system
     and u.external_user_id = r.external_user_id
    where u.id = auth.uid()
      and r.asset_id = p_asset_id
  );
$$;

create or replace function public.trilho_student_owns_version(p_version_id uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.asset_versions v
    where v.id = p_version_id and public.trilho_student_owns_asset(v.asset_id)
  );
$$;

create or replace function public.trilho_student_owns_instance(p_instance_id uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.approval_instances i
    where i.id = p_instance_id and public.trilho_student_owns_asset(i.asset_id)
  );
$$;

revoke all on function public.is_trilho_student()                 from public, anon;
revoke all on function public.trilho_student_owns_asset(uuid)    from public, anon;
revoke all on function public.trilho_student_owns_version(uuid)  from public, anon;
revoke all on function public.trilho_student_owns_instance(uuid) from public, anon;
grant execute on function public.is_trilho_student()                 to authenticated;
grant execute on function public.trilho_student_owns_asset(uuid)    to authenticated;
grant execute on function public.trilho_student_owns_version(uuid)  to authenticated;
grant execute on function public.trilho_student_owns_instance(uuid) to authenticated;

-- 4) Restrictive policies --------------------------------------------------------
-- Campaigns: nothing for students.
drop policy if exists "trilho student: no campaigns" on public.campaigns;
create policy "trilho student: no campaigns" on public.campaigns
  as restrictive for all to authenticated
  using (not public.is_trilho_student())
  with check (not public.is_trilho_student());

-- Invites: already lead-only; belt and braces.
drop policy if exists "trilho student: no invites" on public.invites;
create policy "trilho student: no invites" on public.invites
  as restrictive for all to authenticated
  using (not public.is_trilho_student())
  with check (not public.is_trilho_student());

-- Assets: own Trilho assets only (read + update; inserts of new assets fail
-- because no review request links a not-yet-existing asset to them).
drop policy if exists "trilho student: own assets" on public.assets;
create policy "trilho student: own assets" on public.assets
  as restrictive for all to authenticated
  using (not public.is_trilho_student() or public.trilho_student_owns_asset(id))
  with check (not public.is_trilho_student() or public.trilho_student_owns_asset(id));

-- Versions of own assets (read, upload, flip is_current).
drop policy if exists "trilho student: own versions" on public.asset_versions;
create policy "trilho student: own versions" on public.asset_versions
  as restrictive for all to authenticated
  using (not public.is_trilho_student() or public.trilho_student_owns_asset(asset_id))
  with check (not public.is_trilho_student() or public.trilho_student_owns_asset(asset_id));

-- Approval instances of own assets (the first upload starts one).
drop policy if exists "trilho student: own approval instances" on public.approval_instances;
create policy "trilho student: own approval instances" on public.approval_instances
  as restrictive for all to authenticated
  using (not public.is_trilho_student() or public.trilho_student_owns_asset(asset_id))
  with check (not public.is_trilho_student() or public.trilho_student_owns_asset(asset_id));

-- Comments: students read comments on their own versions and write none.
drop policy if exists "trilho student: read own comments" on public.comments;
create policy "trilho student: read own comments" on public.comments
  as restrictive for select to authenticated
  using (not public.is_trilho_student() or public.trilho_student_owns_version(asset_version_id));

drop policy if exists "trilho student: no comment writes" on public.comments;
create policy "trilho student: no comment writes" on public.comments
  as restrictive for insert to authenticated
  with check (not public.is_trilho_student());

-- Step decisions: read own (stepper), never write.
drop policy if exists "trilho student: read own decisions" on public.step_decisions;
create policy "trilho student: read own decisions" on public.step_decisions
  as restrictive for select to authenticated
  using (not public.is_trilho_student() or public.trilho_student_owns_instance(approval_instance_id));

drop policy if exists "trilho student: no decision writes" on public.step_decisions;
create policy "trilho student: no decision writes" on public.step_decisions
  as restrictive for insert to authenticated
  with check (not public.is_trilho_student());

-- Approval paths / steps: only those used by an asset the student can see
-- (the subquery runs under the student's own RLS on assets).
drop policy if exists "trilho student: own paths" on public.approval_paths;
create policy "trilho student: own paths" on public.approval_paths
  as restrictive for select to authenticated
  using (
    not public.is_trilho_student()
    or exists (select 1 from public.assets a where a.approval_path_id = approval_paths.id)
  );

drop policy if exists "trilho student: own steps" on public.approval_steps;
create policy "trilho student: own steps" on public.approval_steps
  as restrictive for select to authenticated
  using (
    not public.is_trilho_student()
    or exists (select 1 from public.approval_paths p where p.id = approval_steps.approval_path_id)
  );

-- Audit trail: students never read it. They may only append events about their
-- own assets as themselves (the engine writes submitted / routed / new_version).
drop policy if exists "trilho student: no audit read" on public.audit_events;
create policy "trilho student: no audit read" on public.audit_events
  as restrictive for select to authenticated
  using (not public.is_trilho_student());

drop policy if exists "trilho student: own audit inserts" on public.audit_events;
create policy "trilho student: own audit inserts" on public.audit_events
  as restrictive for insert to authenticated
  with check (
    not public.is_trilho_student()
    or (actor_id = auth.uid() and asset_id is not null and public.trilho_student_owns_asset(asset_id))
  );

-- Storage: the app uploads to the "assets" bucket under "<uploader id>/…"
-- (uploadNewVersionAction: <user.id>/<assetId>/<ts>.<ext>; submitAssetAction:
-- <user.id>/<ts>.<ext>). Students may only write inside their own folder.
drop policy if exists "trilho student: own storage folder" on storage.objects;
create policy "trilho student: own storage folder" on storage.objects
  as restrictive for insert to authenticated
  with check (
    bucket_id <> 'assets'
    or not public.is_trilho_student()
    or (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "trilho student: own storage folder update" on storage.objects;
create policy "trilho student: own storage folder update" on storage.objects
  as restrictive for update to authenticated
  using (
    bucket_id <> 'assets'
    or not public.is_trilho_student()
    or (storage.foldername(name))[1] = auth.uid()::text
  );
