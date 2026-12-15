-- 0007 — Trilho integration foundation.
--
-- Trilho (a fictional students' job-application tracker) asks Greenlight to
-- review a CV / cover letter / portfolio through the REST API in
-- docs/integration/greenlight-api.yaml. This migration adds:
--   1. reviewer types peer / career_service / mentor;
--   2. a system_key on campaigns and approval paths so integration-owned rows
--      never take part in the marketing auto-routing;
--   3. a fictional, non-login system user that owns integration rows (the
--      created_by / submitted_by columns are NOT NULL FKs to public.users);
--   4. the "Trilho — applications" campaign and its 3-step approval path;
--   5. trilho_review_requests (asset ↔ Trilho request link) and
--      idempotency_keys, both RLS-locked with NO policies: only the server
--      integration code (service role) reads or writes them;
--   6. create_trilho_review_request(), which creates the asset (no version
--      yet) and its link row in one transaction.
-- audit_events is not touched.
--
-- Write-only: applied by hand to the development Supabase project.

-- 1) Reviewer types -----------------------------------------------------------
alter table public.users drop constraint if exists users_reviewer_type_check;
alter table public.users add constraint users_reviewer_type_check
  check (reviewer_type is null or reviewer_type in
    ('brand', 'legal', 'exec', 'peer', 'career_service', 'mentor'));

alter table public.approval_steps drop constraint if exists approval_steps_reviewer_type_check;
alter table public.approval_steps add constraint approval_steps_reviewer_type_check
  check (reviewer_type in ('brand', 'legal', 'exec', 'peer', 'career_service', 'mentor'));

alter table public.invites drop constraint if exists invites_reviewer_type_check;
alter table public.invites add constraint invites_reviewer_type_check
  check (reviewer_type in ('brand', 'legal', 'exec', 'peer', 'career_service', 'mentor'));

-- 2) System keys --------------------------------------------------------------
alter table public.campaigns      add column if not exists system_key text unique;
alter table public.approval_paths add column if not exists system_key text unique;

-- 3) Fictional system user (cannot log in: no password) ----------------------
insert into auth.users (
  id, instance_id, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, aud, role,
  confirmation_token, recovery_token,
  email_change, email_change_token_new, email_change_token_current,
  phone_change, phone_change_token, reauthentication_token
) values (
  '99999999-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'trilho-integration@example.com',
  '',
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}', '{"system":true}',
  'authenticated', 'authenticated',
  '', '', '', '', '', '', '', ''
)
on conflict (id) do nothing;

insert into public.users (id, full_name, email, role, reviewer_type) values
  ('99999999-0000-0000-0000-000000000001', 'Trilho integration (system)',
   'trilho-integration@example.com', 'unassigned', null)
on conflict (id) do nothing;

-- 4) Campaign + approval path -------------------------------------------------
insert into public.campaigns (id, name, description, launch_date, status, created_by, system_key) values (
  'cccccccc-7777-0000-0000-000000000001',
  'Trilho — applications',
  'Document reviews (CV, cover letter, portfolio) requested by students through Trilho.',
  '2027-12-31',
  'active',
  '99999999-0000-0000-0000-000000000001',
  'trilho_applications'
)
on conflict (id) do nothing;

insert into public.approval_paths (id, name, description, applies_when, created_by, system_key) values (
  'bbbbbbbb-7777-0000-0000-000000000001',
  'Trilho — document review',
  'Peer → Career Service → Mentor. Used only by the Trilho integration.',
  null,
  '99999999-0000-0000-0000-000000000001',
  'trilho_document_review'
)
on conflict (id) do nothing;

insert into public.approval_steps (approval_path_id, step_order, reviewer_type, sla_hours) values
  ('bbbbbbbb-7777-0000-0000-000000000001', 1, 'peer',           48),
  ('bbbbbbbb-7777-0000-0000-000000000001', 2, 'career_service', 48),
  ('bbbbbbbb-7777-0000-0000-000000000001', 3, 'mentor',         48)
on conflict (approval_path_id, step_order) do nothing;

-- 5a) Asset ↔ Trilho request link ----------------------------------------------
create table public.trilho_review_requests (
  id                      uuid primary key default gen_random_uuid(),
  asset_id                uuid not null unique references public.assets(id) on delete cascade,
  client_system           text not null,
  external_application_id text not null check (char_length(external_application_id) between 1 and 100),
  external_user_id        text not null check (char_length(external_user_id) between 1 and 100),
  display_name            text not null check (char_length(display_name) between 1 and 200),
  document_type           text not null check (document_type in ('cv', 'cover_letter', 'portfolio')),
  job_company             text not null check (char_length(job_company) between 1 and 200),
  job_role                text not null check (char_length(job_role) between 1 and 200),
  job_type                text not null check (char_length(job_type) between 1 and 100),
  job_deadline            date,
  -- sequence of the last webhook event applied to this request (0 = none yet)
  sequence                integer not null default 0 check (sequence >= 0),
  -- set when the asset reaches approved / archived; frees the "one active" slot
  closed_at               timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- At most one active review request per application + document type.
create unique index trilho_review_requests_one_active
  on public.trilho_review_requests (client_system, external_application_id, document_type)
  where closed_at is null;

-- 5b) Idempotency keys (24 h retention, enforced by the API code) ---------------
create table public.idempotency_keys (
  client_system   text not null,
  -- SHA-256 hex of the Idempotency-Key header; the raw key is never stored
  key_hash        text not null,
  request_hash    text not null,
  -- null while the first request is still running
  response_status integer,
  response_body   jsonb,
  created_at      timestamptz not null default now(),
  primary key (client_system, key_hash)
);

create index idempotency_keys_created_at on public.idempotency_keys (created_at);

comment on table public.idempotency_keys is
  'Idempotency-Key store for /api/v1 POSTs. Rows older than 24 hours are expired and may be deleted.';

-- 5c) RLS: enabled, no policies — only the service role (integration code) ---
alter table public.trilho_review_requests enable row level security;
alter table public.idempotency_keys       enable row level security;

revoke all on table public.trilho_review_requests from anon, authenticated;
revoke all on table public.idempotency_keys       from anon, authenticated;

-- 5d) Close the link row when the asset leaves the active states ---------------
-- SECURITY DEFINER because reviewers approve through their own session and the
-- link table has no policies for them.
create or replace function public.trilho_close_review_request()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.status in ('approved', 'archived') and old.status is distinct from new.status then
    update public.trilho_review_requests
      set closed_at = coalesce(closed_at, now()),
          updated_at = now()
      where asset_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.trilho_close_review_request() from public, anon, authenticated;

drop trigger if exists trilho_close_review_request on public.assets;
create trigger trilho_close_review_request
  after update of status on public.assets
  for each row execute function public.trilho_close_review_request();

-- 6) Atomic create ------------------------------------------------------------
-- Creates the asset (draft, no version — the student uploads version 1 later)
-- and its link row in one transaction. A second active request for the same
-- application + document type raises unique_violation (23505) and rolls back
-- the asset too. Job data stays in the RLS-locked link table; the asset only
-- carries what reviewers see in lists (document type + display name, deadline).
create or replace function public.create_trilho_review_request(
  p_client_system           text,
  p_external_application_id text,
  p_document_type           text,
  p_external_user_id        text,
  p_display_name            text,
  p_job_company             text,
  p_job_role                text,
  p_job_type                text,
  p_job_deadline            date
)
returns public.trilho_review_requests
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_campaign_id uuid;
  v_path_id     uuid;
  v_asset_id    uuid;
  v_label       text;
  v_row         public.trilho_review_requests;
begin
  select id into v_campaign_id from public.campaigns where system_key = 'trilho_applications';
  select id into v_path_id from public.approval_paths where system_key = 'trilho_document_review';
  if v_campaign_id is null or v_path_id is null then
    raise exception 'Trilho campaign or approval path is missing';
  end if;

  v_label := case p_document_type
    when 'cv' then 'CV'
    when 'cover_letter' then 'Cover letter'
    when 'portfolio' then 'Portfolio'
    else p_document_type
  end;

  insert into public.assets (campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
  values (v_campaign_id, v_label || ' — ' || p_display_name, 'other', false, v_path_id, 'draft',
          '99999999-0000-0000-0000-000000000001', p_job_deadline)
  returning id into v_asset_id;

  insert into public.trilho_review_requests (
    asset_id, client_system, external_application_id, external_user_id, display_name,
    document_type, job_company, job_role, job_type, job_deadline
  ) values (
    v_asset_id, p_client_system, p_external_application_id, p_external_user_id, p_display_name,
    p_document_type, p_job_company, p_job_role, p_job_type, p_job_deadline
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.create_trilho_review_request(text, text, text, text, text, text, text, text, date)
  from public, anon, authenticated;
grant execute on function public.create_trilho_review_request(text, text, text, text, text, text, text, text, date)
  to service_role;
