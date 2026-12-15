-- 0009 — Trilho webhooks, cancel, audit actions.
--
--   1. approval_instances.status gains 'cancelled' (a cancelled review must never
--      be decidable again: assertReviewerCanDecide only accepts 'in_progress');
--   2. audit_events.action gains 'trilho_review_requested' and 'trilho_cancelled'
--      (constraint only: audit rows are never updated or deleted);
--   3. trilho_webhook_events: append-only record of every event sent to Trilho,
--      RLS-locked with NO policies;
--   4. trilho_append_event(): takes the next sequence number and records the
--      event in one transaction, returning the state right after the event;
--   5. record_trilho_event(): what Server Actions call (as the signed-in user)
--      after a reviewer decision or a student upload. Returns NULL for assets that
--      are not Trilho reviews, so marketing assets never produce an event;
--   6. cancel_trilho_review_request(): the whole cancel in one transaction;
--   7. create_trilho_review_request() now also writes the 'trilho_review_requested'
--      audit event (same signature and behaviour otherwise).
--
-- Write-only: applied by hand to the development Supabase project.
-- Check after applying:
--   select record_trilho_event('<marketing asset id>', 'approved');  -- null, as a reviewer

-- 1) Cancelled approval instances ---------------------------------------------
alter table public.approval_instances drop constraint if exists approval_instances_status_check;
alter table public.approval_instances add constraint approval_instances_status_check
  check (status in ('in_progress', 'approved', 'changes_requested', 'cancelled'));

-- 2) New audit actions --------------------------------------------------------
alter table public.audit_events drop constraint if exists audit_events_action_check;
alter table public.audit_events add constraint audit_events_action_check
  check (action in (
    'submitted', 'routed', 'approved_step', 'changes_requested',
    'new_version', 'fully_approved', 'archived',
    'trilho_review_requested', 'trilho_cancelled'
  ));

-- 3) Webhook events (the id is the contract's eventId) --------------------------
create table if not exists public.trilho_webhook_events (
  id                uuid primary key default gen_random_uuid(),
  review_request_id uuid not null references public.trilho_review_requests(id) on delete cascade,
  sequence          integer not null check (sequence >= 1),
  type              text not null check (type in ('new_version', 'step_changed', 'changes_requested', 'approved', 'cancelled')),
  occurred_at       timestamptz not null default now(),
  unique (review_request_id, sequence)
);

alter table public.trilho_webhook_events enable row level security;
revoke all on table public.trilho_webhook_events from anon, authenticated;

-- 4) Next sequence number + event row + state snapshot, in one transaction -----
-- The UPDATE … RETURNING takes the link row's lock, so concurrent callers get
-- consecutive numbers; the unique index is the last line of defence.
create or replace function public.trilho_append_event(p_link_id uuid, p_type text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_link     public.trilho_review_requests;
  v_event_id uuid;
  v_now      timestamptz := now();
begin
  update public.trilho_review_requests
     set sequence = sequence + 1,
         updated_at = v_now
   where id = p_link_id
  returning * into v_link;
  if not found then
    raise exception 'Trilho review request % not found', p_link_id;
  end if;

  insert into public.trilho_webhook_events (review_request_id, sequence, type, occurred_at)
  values (v_link.id, v_link.sequence, p_type, v_now)
  returning id into v_event_id;

  return jsonb_build_object(
    'event_id',    v_event_id,
    'type',        p_type,
    'sequence',    v_link.sequence,
    'occurred_at', v_now,
    'link', jsonb_build_object(
      'id',                      v_link.id,
      'external_application_id', v_link.external_application_id,
      'sequence',                v_link.sequence,
      'created_at',              v_link.created_at,
      'updated_at',              v_link.updated_at
    ),
    'asset_status', (select a.status from public.assets a where a.id = v_link.asset_id),
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object('step_order', s.step_order, 'reviewer_type', s.reviewer_type) order by s.step_order)
        from public.approval_steps s
        join public.assets a on a.approval_path_id = s.approval_path_id
       where a.id = v_link.asset_id
    ), '[]'::jsonb),
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object('version_num', v.version_num, 'is_current', v.is_current) order by v.version_num)
        from public.asset_versions v
       where v.asset_id = v_link.asset_id
    ), '[]'::jsonb),
    'instance', (
      select jsonb_build_object('current_step', i.current_step, 'status', i.status)
        from public.approval_instances i
       where i.asset_id = v_link.asset_id
       order by i.started_at desc
       limit 1
    )
  );
end;
$$;

revoke all on function public.trilho_append_event(uuid, text) from public, anon, authenticated;

-- 5) Event after a reviewer decision or a student upload -----------------------
-- SECURITY DEFINER because the link table has no policies; the caller is checked
-- here instead: reviewers, admins (marketing_lead), the student who owns the
-- review, or the service role. The type must match the asset's current state,
-- so a caller can never report something that did not happen.
create or replace function public.record_trilho_event(p_asset_id uuid, p_type text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_link_id  uuid;
  v_status   text;
  v_expected text;
begin
  select r.id into v_link_id
    from public.trilho_review_requests r
   where r.asset_id = p_asset_id
   for update;
  if v_link_id is null then
    return null;  -- not a Trilho review: no event
  end if;

  if not (
    auth.role() = 'service_role'
    or exists (select 1 from public.users u where u.id = auth.uid() and u.role in ('reviewer', 'marketing_lead'))
    or public.trilho_student_owns_asset(p_asset_id)
  ) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  v_expected := case p_type
    when 'new_version'       then 'in_review'
    when 'step_changed'      then 'in_review'
    when 'changes_requested' then 'changes_requested'
    when 'approved'          then 'approved'
    when 'cancelled'         then 'archived'
  end;
  if v_expected is null then
    raise exception 'unknown event type' using errcode = '22023';
  end if;

  select a.status into v_status from public.assets a where a.id = p_asset_id;
  if v_status is distinct from v_expected then
    raise exception 'event does not match the asset state' using errcode = '22023';
  end if;

  -- Terminal events happen once.
  if p_type in ('approved', 'cancelled') and exists (
    select 1 from public.trilho_webhook_events e where e.review_request_id = v_link_id and e.type = p_type
  ) then
    raise exception 'terminal event already recorded' using errcode = '22023';
  end if;

  return public.trilho_append_event(v_link_id, p_type);
end;
$$;

revoke all on function public.record_trilho_event(uuid, text) from public, anon;
grant execute on function public.record_trilho_event(uuid, text) to authenticated, service_role;

-- 6) Cancel through the API, in one transaction ---------------------------------
-- Returns {"kind":"not_found"}, {"kind":"final"} (already approved / cancelled)
-- or {"kind":"cancelled","snapshot":{…}}.
create or replace function public.cancel_trilho_review_request(p_id uuid, p_client_system text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_link   public.trilho_review_requests;
  v_status text;
begin
  select * into v_link
    from public.trilho_review_requests
   where id = p_id and client_system = p_client_system
   for update;
  if not found then
    return jsonb_build_object('kind', 'not_found');
  end if;

  select a.status into v_status from public.assets a where a.id = v_link.asset_id for update;
  if v_status in ('approved', 'archived') then
    return jsonb_build_object('kind', 'final');
  end if;

  update public.assets set status = 'archived' where id = v_link.asset_id;

  update public.approval_instances
     set status = 'cancelled',
         completed_at = coalesce(completed_at, now())
   where asset_id = v_link.asset_id
     and status <> 'approved';

  -- The trigger from 0007 also does this; explicit so the cancel never depends on it.
  update public.trilho_review_requests
     set closed_at = coalesce(closed_at, now())
   where id = v_link.id;

  insert into public.audit_events (asset_id, actor_id, action, metadata)
  values (v_link.asset_id, '99999999-0000-0000-0000-000000000001', 'trilho_cancelled',
          jsonb_build_object('client_system', p_client_system, 'review_request_id', v_link.id));

  return jsonb_build_object('kind', 'cancelled', 'snapshot', public.trilho_append_event(v_link.id, 'cancelled'));
end;
$$;

revoke all on function public.cancel_trilho_review_request(uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_trilho_review_request(uuid, text) to service_role;

-- 7) Creation now writes its audit event (actor: the Trilho system user) -------
-- Same as 0007 plus the audit insert. No job data goes into the audit metadata:
-- every authenticated user can read the audit trail.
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

  insert into public.audit_events (asset_id, actor_id, action, metadata)
  values (v_asset_id, '99999999-0000-0000-0000-000000000001', 'trilho_review_requested',
          jsonb_build_object('client_system', p_client_system, 'document_type', p_document_type,
                             'review_request_id', v_row.id));

  return v_row;
end;
$$;

revoke all on function public.create_trilho_review_request(text, text, text, text, text, text, text, text, date)
  from public, anon, authenticated;
grant execute on function public.create_trilho_review_request(text, text, text, text, text, text, text, text, date)
  to service_role;
