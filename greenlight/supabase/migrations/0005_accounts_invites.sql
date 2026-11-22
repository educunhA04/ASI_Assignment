-- 0005 — accounts, invites and role management.
--
-- Adds an "unassigned" role, an invites table (admin-only via RLS), and the
-- SECURITY DEFINER functions that enforce the account rules in the database:
-- role may only be set by an invite preset or by an admin, never by the user.

-- 1) Allow the "unassigned" role ---------------------------------------------
alter table public.users drop constraint users_role_check;
alter table public.users add constraint users_role_check
  check (role in ('marketing_lead', 'reviewer', 'creator', 'unassigned'));

-- 2) Invites -----------------------------------------------------------------
create table public.invites (
  id            uuid primary key default gen_random_uuid(),
  role          text check (role in ('marketing_lead', 'reviewer', 'creator')),
  reviewer_type text check (reviewer_type in ('brand', 'legal', 'exec')),
  label         text,
  created_by    uuid not null references public.users(id),
  revoked       boolean not null default false,
  created_at    timestamptz not null default now()
);

alter table public.invites enable row level security;

create policy "invites: lead read" on public.invites
  for select using (
    exists (select 1 from public.users where id = auth.uid() and role = 'marketing_lead')
  );

create policy "invites: lead insert" on public.invites
  for insert with check (
    created_by = auth.uid()
    and exists (select 1 from public.users where id = auth.uid() and role = 'marketing_lead')
  );

create policy "invites: lead update" on public.invites
  for update using (
    exists (select 1 from public.users where id = auth.uid() and role = 'marketing_lead')
  );

-- 3) RPCs --------------------------------------------------------------------

-- Public: read a single invite by its (unguessable) id so the join page can
-- show the invited role before signup. Returns exactly one row.
create or replace function public.get_invite(p_invite_id uuid)
returns table(valid boolean, role text, reviewer_type text, label text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- Only surface a live invite; a revoked or missing one yields valid=false
  -- with no role leaked.
  return query
    select true, i.role, i.reviewer_type, i.label
    from public.invites i
    where i.id = p_invite_id and i.revoked = false;
  if not found then
    return query select false, null::text, null::text, null::text;
  end if;
end;
$$;

-- Called right after signup. Creates the caller's profile from the invite,
-- but only for a brand-new or still-unassigned user (no re-accept escalation).
create or replace function public.accept_invite(p_invite_id uuid, p_full_name text)
returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid     uuid := auth.uid();
  v_email   text;
  v_invite  public.invites;
  v_current text;
  v_assigned text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_invite from public.invites where id = p_invite_id;
  if not found or v_invite.revoked then raise exception 'invalid invite'; end if;

  select role into v_current from public.users where id = v_uid;
  if v_current is not null and v_current <> 'unassigned' then
    raise exception 'role already set';
  end if;

  select email into v_email from auth.users where id = v_uid;
  v_assigned := coalesce(v_invite.role, 'unassigned');

  insert into public.users (id, full_name, email, role, reviewer_type)
  values (v_uid, p_full_name, v_email, v_assigned, v_invite.reviewer_type)
  on conflict (id) do update
    set full_name     = excluded.full_name,
        role          = excluded.role,
        reviewer_type = excluded.reviewer_type;

  return v_assigned;
end;
$$;

-- Self-service: update only your own display name.
create or replace function public.update_profile(p_full_name text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.users set full_name = p_full_name where id = auth.uid();
end;
$$;

-- Admin-only: set another user's role / reviewer type.
create or replace function public.assign_role(p_user uuid, p_role text, p_reviewer_type text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.users where id = auth.uid() and role = 'marketing_lead') then
    raise exception 'not authorized';
  end if;
  if p_role not in ('marketing_lead', 'reviewer', 'creator', 'unassigned') then
    raise exception 'invalid role';
  end if;
  update public.users
    set role = p_role, reviewer_type = p_reviewer_type
    where id = p_user;
end;
$$;

-- Admin-only: list every member for the team screen.
create or replace function public.list_members()
returns table(id uuid, full_name text, email text, role text, reviewer_type text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'marketing_lead') then
    raise exception 'not authorized';
  end if;
  return query
    select u.id, u.full_name, u.email, u.role, u.reviewer_type
    from public.users u
    order by u.role, u.full_name;
end;
$$;

grant execute on function public.get_invite(uuid)                to anon, authenticated;
grant execute on function public.accept_invite(uuid, text)       to authenticated;
grant execute on function public.update_profile(text)            to authenticated;
grant execute on function public.assign_role(uuid, text, text)   to authenticated;
grant execute on function public.list_members()                  to authenticated;
