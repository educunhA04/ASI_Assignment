# Design — Accounts, invites and role management

Date: 2026-11-22 · Status: proposed (awaiting approval)

## Intent / why

Today Greenlight only has login. All accounts were seeded by hand, so there is
no way to onboard a new person or change a password through the app. We want an
**invite-based onboarding** where an admin brings people in and controls their
role, plus a small **account settings** screen so anyone can edit their name and
change their password. Fictitious emails must work with no email verification.

"Admin" maps onto the existing **`marketing_lead`** role (the product's
"conductor") — we do not add a separate admin role. A working admin already
exists (`lead@greenlight.com` / `greenlight123`, a `marketing_lead`), so
bootstrap is not a problem: that account creates the first invites.

## Goals

- An admin can generate an **invite link** and, optionally, preset the role the
  invitee will get.
- A person opens the link, registers (name, email, password) and lands in the
  app — either with the preset role, or as **`unassigned`** (no access) until an
  admin gives them a role.
- An admin can see team members and **assign / change roles** (and reviewer
  type) after the fact.
- Any logged-in user can **edit their full name** and **change their password**.
- New accounts can log in immediately with made-up emails (no email
  confirmation).

## Non-goals

- Multi-tenant "projects"/organisations with data isolated per project (that was
  Leitura B; explicitly out).
- Changing email address, password reset by email, invite expiry or single-use
  tracking, actually *sending* emails (links are copy-paste), social login.

## Anti-goals (would make this a failure even if it works)

- Any path where a user can set or escalate **their own role** (e.g. self-signup
  that lets you pick `marketing_lead`). Role comes only from an invite preset or
  an admin assignment.
- Leaking the list of invites or users to unauthenticated visitors.

## Constraints (from the current code)

- Auth is Supabase email/password; profile lives in `public.users`
  (`id, full_name, email, role, reviewer_type`). `role` is `NOT NULL` with
  CHECK `('marketing_lead','reviewer','creator')`; `reviewer_type` is
  nullable CHECK `('brand','legal','exec')`.
- **No trigger** creates the profile row on signup — the flow must create it.
- `public.users` currently has no UPDATE RLS policy, so role/profile writes must
  go through controlled server logic.
- Email confirmation is a **Supabase project setting**, not code.

## Approaches considered

**Chosen — Leitura A: single workspace + invites, writes via SECURITY DEFINER
RPCs.** Keep the app single-team. Add an `invites` table and three Postgres
functions (`accept_invite`, `update_profile`, `assign_role`) that run with
definer rights and enforce the rules in the database. The UI calls them through
server actions.
*Why:* role rules (no self-escalation, admin-only assignment, token validation)
live in one place in the DB and can't be bypassed from the client.

**Rejected — broad RLS policies instead of RPCs.** Let the join page read
`invites` and let users `UPDATE public.users` directly under RLS.
*Why not:* anon read of `invites` leaks every invite; a self-update policy on
`users` can't easily stop a user changing their own `role` → escalation.

**Rejected — service_role server actions.** Create users / assign roles with the
service-role key in server actions.
*Why not:* needs the service key in the app's env (currently anon-only) and
widens the blast radius for no real gain over definer RPCs.

## The how (decided)

### Data model (migration `0005_accounts_invites.sql`)

- Extend `users_role_check` to also allow `'unassigned'`.
- New table `public.invites`:
  `id uuid pk default gen_random_uuid()` (the token in the URL),
  `role text null` CHECK in the three real roles (null ⇒ assign later),
  `reviewer_type text null` CHECK brand/legal/exec,
  `label text null` (admin's note, e.g. "Jane – brand"),
  `created_by uuid not null references users(id)`,
  `revoked boolean not null default false`,
  `created_at timestamptz not null default now()`.
  Reusable until revoked (no expiry / single-use for the MVP).
- RLS on `invites`: only `marketing_lead` may select/insert/update. The public
  join page never reads the table directly — see RPCs.

### RPCs (SECURITY DEFINER, `search_path = public`)

- `get_invite(p_invite_id uuid)` — callable by **anon**, returns only
  `(valid, role, reviewer_type, label)` for that one invite. Lets the public
  join page show the invited role before signup. Safe because the id is an
  unguessable UUID (the token itself) and nothing else is exposed.
- `accept_invite(p_invite_id uuid, p_full_name text)` — called right after
  signup (so `auth.uid()` exists). Validates the invite is real and not revoked,
  then upserts `public.users` for `auth.uid()` with email from `auth.users`,
  the given name, and the invite's `role` (or `'unassigned'`) and
  `reviewer_type`. **Only applies a role to a brand-new or `unassigned` user** —
  if the caller already has a real role it raises, so an existing user can't
  re-run it with another link to escalate. Returns the assigned role.
- `update_profile(p_full_name text)` — updates **only** `full_name` for
  `auth.uid()`.
- `assign_role(p_user uuid, p_role text, p_reviewer_type text)` — guarded to
  callers whose own role is `marketing_lead`; sets another user's role /
  reviewer type.

Password change uses `supabase.auth.updateUser({ password })` (no RLS involved).

### Screens / routes

1. **`/join/[token]`** (public): shows the role the invite grants (or "role to be
   assigned by an admin"), form name/email/password → `signUp` →
   `accept_invite` → redirect to `/dashboard` (or `/pending` if unassigned).
   Bad/revoked token → a clear "invalid invite" state.
2. **`/settings`** (any authed user): edit full name (`update_profile`), change
   password (`auth.updateUser`); email shown read-only.
3. **`/team`** (marketing_lead only): member list with role + reviewer type and
   an inline control to assign/change it (`assign_role`); a "Create invite
   button" that inserts an invite and shows a **copyable link**; list existing
   invites with a revoke action.
4. **`/pending`**: shown to `role = 'unassigned'` users — "Your account is
   waiting for an admin to assign a role."

### Middleware / nav

- Middleware: an authenticated user with `role = 'unassigned'` is sent to
  `/pending` (and kept out of the app); everyone else unchanged.
- Sidebar: add **Settings** for all; **Team** only for `marketing_lead`.

### Config (one-time, done in Supabase dashboard — I'll guide you)

- Authentication → Email provider → **turn "Confirm email" off**, so made-up
  emails work and new users can sign in immediately.

## Left to the builder

- Visual styling to match the existing Tailwind design system and copy wording.
- Exact placement of the invite-link copy UI and the member-row role control.
- Automated tests: unit around the RPC rules (via SQL/HTTP) and an E2E
  "create invite → join → admin assigns role" flow, mirroring the existing
  test setup.
