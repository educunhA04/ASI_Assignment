-- Greenlight — initial schema
-- Run this in Supabase SQL editor to bootstrap the database.

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ─────────────────────────────────────────
-- USERS (mirrors Supabase auth.users)
-- ─────────────────────────────────────────
create table public.users (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null,
  email       text not null unique,
  role        text not null check (role in ('marketing_lead', 'reviewer', 'creator')),
  reviewer_type text check (
    reviewer_type is null or reviewer_type in ('brand', 'legal', 'exec')
  ),
  created_at  timestamptz not null default now()
);
-- reviewer_type is only set when role = 'reviewer'

-- ─────────────────────────────────────────
-- CAMPAIGNS
-- ─────────────────────────────────────────
create table public.campaigns (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text,
  launch_date date not null,
  status      text not null default 'active' check (status in ('active', 'completed', 'archived')),
  created_by  uuid not null references public.users(id),
  created_at  timestamptz not null default now()
);

-- ─────────────────────────────────────────
-- APPROVAL PATHS (templates)
-- ─────────────────────────────────────────
create table public.approval_paths (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  description  text,
  -- routing rule: auto-assign when asset copy contains these keywords
  applies_when text,
  created_by   uuid not null references public.users(id),
  created_at   timestamptz not null default now()
);

create table public.approval_steps (
  id               uuid primary key default gen_random_uuid(),
  approval_path_id uuid not null references public.approval_paths(id) on delete cascade,
  step_order       integer not null,
  reviewer_type    text not null check (reviewer_type in ('brand', 'legal', 'exec')),
  -- NULL means any available reviewer of that type
  assigned_to      uuid references public.users(id),
  sla_hours        integer not null default 24,
  created_at       timestamptz not null default now(),
  unique (approval_path_id, step_order)
);

-- ─────────────────────────────────────────
-- ASSETS
-- ─────────────────────────────────────────
create table public.assets (
  id               uuid primary key default gen_random_uuid(),
  campaign_id      uuid not null references public.campaigns(id) on delete cascade,
  name             text not null,
  channel          text not null check (channel in ('social', 'email', 'paid', 'web', 'in-store', 'other')),
  has_price_claim  boolean not null default false,
  approval_path_id uuid references public.approval_paths(id),
  status           text not null default 'draft'
    check (status in ('draft', 'in_review', 'changes_requested', 'approved', 'archived')),
  submitted_by     uuid not null references public.users(id),
  launch_date      date,
  created_at       timestamptz not null default now()
);

create table public.asset_versions (
  id          uuid primary key default gen_random_uuid(),
  asset_id    uuid not null references public.assets(id) on delete cascade,
  version_num integer not null,
  file_url    text not null,
  file_name   text not null,
  file_type   text not null,
  is_current  boolean not null default true,
  uploaded_by uuid not null references public.users(id),
  uploaded_at timestamptz not null default now(),
  unique (asset_id, version_num)
);

-- ─────────────────────────────────────────
-- APPROVAL INSTANCES (per-asset state)
-- ─────────────────────────────────────────
create table public.approval_instances (
  id               uuid primary key default gen_random_uuid(),
  asset_id         uuid not null references public.assets(id) on delete cascade,
  approval_path_id uuid not null references public.approval_paths(id),
  current_step     integer not null default 1,
  status           text not null default 'in_progress'
    check (status in ('in_progress', 'approved', 'changes_requested')),
  started_at       timestamptz not null default now(),
  completed_at     timestamptz
);

create table public.step_decisions (
  id                    uuid primary key default gen_random_uuid(),
  approval_instance_id  uuid not null references public.approval_instances(id) on delete cascade,
  step_order            integer not null,
  asset_version_id      uuid not null references public.asset_versions(id),
  reviewer_id           uuid not null references public.users(id),
  decision              text not null check (decision in ('approved', 'changes_requested')),
  comment               text,
  decided_at            timestamptz not null default now()
);

-- ─────────────────────────────────────────
-- COMMENTS (pinned to asset versions)
-- ─────────────────────────────────────────
create table public.comments (
  id               uuid primary key default gen_random_uuid(),
  asset_version_id uuid not null references public.asset_versions(id) on delete cascade,
  author_id        uuid not null references public.users(id),
  body             text not null,
  created_at       timestamptz not null default now()
);

-- ─────────────────────────────────────────
-- AUDIT EVENTS (immutable — no UPDATE/DELETE)
-- ─────────────────────────────────────────
create table public.audit_events (
  id               uuid primary key default gen_random_uuid(),
  asset_id         uuid references public.assets(id),
  asset_version_id uuid references public.asset_versions(id),
  actor_id         uuid not null references public.users(id),
  action           text not null check (action in (
    'submitted', 'routed', 'approved_step', 'changes_requested',
    'new_version', 'fully_approved', 'archived'
  )),
  metadata         jsonb,
  created_at       timestamptz not null default now()
);

-- ─────────────────────────────────────────
-- ROW LEVEL SECURITY
-- ─────────────────────────────────────────
alter table public.users            enable row level security;
alter table public.campaigns        enable row level security;
alter table public.approval_paths   enable row level security;
alter table public.approval_steps   enable row level security;
alter table public.assets           enable row level security;
alter table public.asset_versions   enable row level security;
alter table public.approval_instances enable row level security;
alter table public.step_decisions   enable row level security;
alter table public.comments         enable row level security;
alter table public.audit_events     enable row level security;

-- Users can read their own row
create policy "users: read own" on public.users
  for select using (auth.uid() = id);

-- Authenticated users can read all campaigns
create policy "campaigns: authenticated read" on public.campaigns
  for select using (auth.role() = 'authenticated');

create policy "campaigns: lead/creator insert" on public.campaigns
  for insert with check (
    exists (select 1 from public.users where id = auth.uid() and role in ('marketing_lead', 'creator'))
  );

-- Assets: all authenticated users can read
create policy "assets: authenticated read" on public.assets
  for select using (auth.role() = 'authenticated');

create policy "assets: creator/lead insert" on public.assets
  for insert with check (auth.role() = 'authenticated');

create policy "assets: creator/lead update" on public.assets
  for update using (auth.role() = 'authenticated');

-- Asset versions: authenticated read
create policy "asset_versions: authenticated read" on public.asset_versions
  for select using (auth.role() = 'authenticated');

create policy "asset_versions: insert" on public.asset_versions
  for insert with check (auth.role() = 'authenticated');

create policy "asset_versions: update is_current" on public.asset_versions
  for update using (auth.role() = 'authenticated');

-- Approval paths: all authenticated users can read
create policy "approval_paths: authenticated read" on public.approval_paths
  for select using (auth.role() = 'authenticated');

create policy "approval_steps: authenticated read" on public.approval_steps
  for select using (auth.role() = 'authenticated');

-- Approval instances and decisions: authenticated read
create policy "approval_instances: authenticated read" on public.approval_instances
  for select using (auth.role() = 'authenticated');

create policy "approval_instances: insert/update" on public.approval_instances
  for all using (auth.role() = 'authenticated');

create policy "step_decisions: authenticated read" on public.step_decisions
  for select using (auth.role() = 'authenticated');

create policy "step_decisions: insert" on public.step_decisions
  for insert with check (auth.role() = 'authenticated');

-- Comments: authenticated read/insert
create policy "comments: authenticated read" on public.comments
  for select using (auth.role() = 'authenticated');

create policy "comments: insert" on public.comments
  for insert with check (auth.role() = 'authenticated');

-- Audit trail: read only — no update/delete policies
create policy "audit_events: authenticated read" on public.audit_events
  for select using (auth.role() = 'authenticated');

create policy "audit_events: insert" on public.audit_events
  for insert with check (auth.role() = 'authenticated');

-- ─────────────────────────────────────────
-- SEED — approval path templates
-- ─────────────────────────────────────────
-- (Run after creating your first marketing_lead user and replacing the UUID)
-- insert into public.approval_paths ...
