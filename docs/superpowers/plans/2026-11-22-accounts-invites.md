# Accounts, Invites and Role Management — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an admin onboard teammates through invite links (role preset or assigned later), let anyone edit their name and change their password, with no email verification.

**Architecture:** Single-workspace Greenlight. "Admin" = the `marketing_lead` role. Role rules live in Postgres `SECURITY DEFINER` functions so the client can't bypass them; the Next.js App-Router UI calls them through server actions. Invite CRUD for the admin goes through ordinary RLS (lead-only policies); the public join page reads a single invite through an anon RPC.

**Tech Stack:** Next.js 16 (App Router, Server Actions), TypeScript, Supabase (Auth + Postgres + RLS), Tailwind, Vitest (unit), Playwright (E2E).

**Spec:** `docs/superpowers/specs/2026-11-22-accounts-invites-design.md`

## Global Constraints

- TypeScript, no `any`; shared types in `src/types/`. (CLAUDE.md)
- Server Components by default; `"use client"` only for event handlers/hooks. (CLAUDE.md)
- DB access through the Supabase clients in `src/lib/supabase/`; never the service-role key client-side. (CLAUDE.md)
- `role` allowed values after this work: `marketing_lead`, `reviewer`, `creator`, `unassigned`. `reviewer_type` ∈ {`brand`,`legal`,`exec`} or null.
- Role may only be set by an invite preset or by `assign_role` (admin). No code path lets a user set their own role. (spec anti-goal)
- **Prerequisite (one-time, Supabase dashboard):** Authentication → Email provider → "Confirm email" **off**. Required before the join flow / E2E can sign in with made-up emails. Coordinated with the human partner; not code.
- Migration file: `greenlight/supabase/migrations/0005_accounts_invites.sql`. Tests mirror existing layout: `greenlight/tests/unit/`, `greenlight/tests/e2e/`.

## Review Focus

- **Invalid or revoked invite token** at `/join/[token]` → a clear "invalid invite" screen, never a crash or a usable form. (test in Task 4)
- **Duplicate email** on join signup → the Supabase error is surfaced on the form, no redirect. (test in Task 4)
- **Unassigned user visits an app route** (`/dashboard`) directly → redirected to `/pending`, no app content leaks. (test in Task 4)
- **Non-admin calls `assign_role`** (or opens `/team`) → rejected by the RPC guard / page guard. (test in Task 1 + Task 5)
- **Already-assigned user re-runs `accept_invite`** with another link → rejected, role unchanged (no escalation). (test in Task 1)

---

### Task 1: Database — schema, RLS and RPCs

**Files:**
- Create: `greenlight/supabase/migrations/0005_accounts_invites.sql`

**Interfaces (produced, relied on by later tasks):**
- Table `public.invites(id uuid pk default gen_random_uuid(), role text null, reviewer_type text null, label text null, created_by uuid not null references public.users(id), revoked boolean not null default false, created_at timestamptz not null default now())`. CHECKs: `role in ('marketing_lead','reviewer','creator')` or null; `reviewer_type in ('brand','legal','exec')` or null.
- RLS on `invites` (lead-only): `select/insert/update` where `exists(select 1 from public.users where id = auth.uid() and role = 'marketing_lead')`. On insert also `created_by = auth.uid()`.
- `get_invite(p_invite_id uuid) returns table(valid boolean, role text, reviewer_type text, label text)` — SECURITY DEFINER, `grant execute to anon, authenticated`. Returns `valid=false` row when missing/revoked.
- `accept_invite(p_invite_id uuid, p_full_name text) returns text` — DEFINER, authenticated. Raises `invalid invite` if missing/revoked; raises `role already set` unless the caller's current `public.users.role` is absent or `'unassigned'`; upserts `public.users` (id=`auth.uid()`, email from `auth.users`, `full_name=p_full_name`, `role=coalesce(invite.role,'unassigned')`, `reviewer_type=invite.reviewer_type`); returns assigned role.
- `update_profile(p_full_name text) returns void` — DEFINER, authenticated. Updates only `full_name` for `auth.uid()`.
- `assign_role(p_user uuid, p_role text, p_reviewer_type text) returns void` — DEFINER, authenticated. Raises `not authorized` unless caller is `marketing_lead`; sets target's `role` and `reviewer_type`.
- `list_members() returns table(id uuid, full_name text, email text, role text, reviewer_type text)` — DEFINER, authenticated. Raises `not authorized` unless caller is `marketing_lead`; returns all `public.users` ordered by `role, full_name`.
- All DEFINER functions set `search_path = public, pg_temp`.

- [ ] **Step 1: Write the migration.** Start by extending the role CHECK: `alter table public.users drop constraint users_role_check;` then re-add it allowing the four values. Then the `invites` table, `alter table public.invites enable row level security;`, the three lead-only policies, and the five functions above. Follow the existing migration's SQL style.

- [ ] **Step 2: Apply the migration** against the Supabase project (via the Supabase MCP `apply_migration`, or `supabase db push`).

- [ ] **Step 3: Verify the admin guard** by impersonating a non-lead in `execute_sql`. `auth.uid()` reads `request.jwt.claims->>'sub'`, so set it to a known **creator** id (e.g. marco's) and call `assign_role`:
```sql
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from public.users where role='creator' limit 1),
                    'role','authenticated')::text, true);
select assign_role((select id from public.users where role='reviewer' limit 1), 'marketing_lead', null);
```
  - Expected: raises `not authorized` (the creator cannot promote anyone). Repeat `list_members()` under the same claims → also raises `not authorized`.
- [ ] **Step 4: Verify the escalation guard.** Under the same creator claims (a user who already has a real role), call `accept_invite` with any invite id:
```sql
select accept_invite((select id from public.invites limit 1), 'Hacker');
```
  - Expected: raises `role already set` — an assigned user cannot re-accept to change role. Then reset: `select set_config('request.jwt.claims','', true);`

- [ ] **Step 5: Commit**
```bash
git add greenlight/supabase/migrations/0005_accounts_invites.sql
git commit -m "feat(db): invites table, unassigned role, account RPCs"
```

---

### Task 2: Shared roles module (pure logic)

**Files:**
- Create: `greenlight/src/lib/accounts/roles.ts`
- Test: `greenlight/tests/unit/roles.test.ts`

**Interfaces (produced):**
- `type AppRole = 'marketing_lead' | 'reviewer' | 'creator' | 'unassigned'`
- `type ReviewerType = 'brand' | 'legal' | 'exec'`
- `ROLE_LABELS: Record<AppRole, string>` — e.g. `marketing_lead: 'Admin (Marketing lead)'`, `reviewer: 'Reviewer'`, `creator: 'Creator'`, `unassigned: 'Unassigned'`.
- `ASSIGNABLE_ROLES: AppRole[]` = `['marketing_lead','reviewer','creator']` (no `unassigned`).
- `isAdmin(role: AppRole | null | undefined): boolean` — true only for `marketing_lead`.
- `needsReviewerType(role: AppRole | null | undefined): boolean` — true only for `reviewer`.
- `describeInvite(role: AppRole | null, reviewerType: ReviewerType | null): string` — `null` role → `'Role assigned later by an admin'`; `reviewer` + `brand` → `'Reviewer · Brand'`; otherwise the role label.
- `buildInviteUrl(origin: string, token: string): string` — returns `` `${origin}/join/${token}` ``.

- [ ] **Step 1: Write the failing tests** in `tests/unit/roles.test.ts`:
```ts
import { isAdmin, needsReviewerType, describeInvite, buildInviteUrl, ASSIGNABLE_ROLES } from "@/lib/accounts/roles";

test("isAdmin only for marketing_lead", () => {
  expect(isAdmin("marketing_lead")).toBe(true);
  expect(isAdmin("creator")).toBe(false);
  expect(isAdmin(null)).toBe(false);
});
test("needsReviewerType only for reviewer", () => {
  expect(needsReviewerType("reviewer")).toBe(true);
  expect(needsReviewerType("marketing_lead")).toBe(false);
});
test("describeInvite wording", () => {
  expect(describeInvite(null, null)).toBe("Role assigned later by an admin");
  expect(describeInvite("reviewer", "brand")).toBe("Reviewer · Brand");
  expect(describeInvite("creator", null)).toBe("Creator");
});
test("buildInviteUrl joins origin and token", () => {
  expect(buildInviteUrl("https://x.app", "abc")).toBe("https://x.app/join/abc");
});
test("ASSIGNABLE_ROLES excludes unassigned", () => {
  expect(ASSIGNABLE_ROLES).not.toContain("unassigned");
});
```
- [ ] **Step 2: Run to verify fail** — `npm test -- roles` → FAIL (module not found).
- [ ] **Step 3: Implement `roles.ts`** with the exports above.
- [ ] **Step 4: Run to verify pass** — `npm test -- roles` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(accounts): shared role helpers"`.

---

### Task 3: Account settings page (`/settings`)

**Files:**
- Create: `greenlight/src/app/(app)/settings/page.tsx` (Server Component: loads profile, renders form)
- Create: `greenlight/src/app/(app)/settings/settings-form.tsx` (`"use client"`)
- Create: `greenlight/src/app/(app)/settings/actions.ts` (`"use server"`)
- Modify: `greenlight/src/components/layout/sidebar.tsx` (add Settings nav item, all roles)

**Interfaces:**
- Consumes: none from other tasks except `ROLE_LABELS` (Task 2) for display.
- `updateNameAction(formData: FormData): Promise<{ error?: string; success?: boolean }>` — reads `full_name`, calls `supabase.rpc('update_profile', { p_full_name })`, `revalidatePath` the app.
- `changePasswordAction(formData: FormData): Promise<{ error?: string; success?: boolean }>` — reads `password`; `if (password.length < 6) return { error }`; calls `supabase.auth.updateUser({ password })`.

- [ ] **Step 1: Implement `actions.ts`** with both actions following the pattern in `src/app/(auth)/login/actions.ts` (server client, `getUser` guard, return `{error}` on failure).
- [ ] **Step 2: Implement `settings-form.tsx`** — two sections (Profile: full name; Security: new password), each its own `<form action={...}>`, loading + inline error/success states, matching `login-form.tsx` styling. Email shown read-only.
- [ ] **Step 3: Implement `page.tsx`** — load `profile` via server client, pass `full_name`/`email`/`role` to the form; heading "Account settings".
- [ ] **Step 4: Add the Settings nav item** to `NAV` in `sidebar.tsx` with `roles: ["marketing_lead","reviewer","creator"]` (a SettingsIcon in the file's icon style).
- [ ] **Step 5: Manual check** — run dev, log in, change name → persists after reload; change password → sign out and back in with the new password. Record result.
- [ ] **Step 6: Commit** — `git commit -m "feat(settings): edit name and change password"`.

---

### Task 4: Join flow, unassigned redirect and pending screen

**Files:**
- Create: `greenlight/src/app/join/[token]/page.tsx` (Server Component: `get_invite`, render form or invalid state)
- Create: `greenlight/src/app/join/[token]/join-form.tsx` (`"use client"`)
- Create: `greenlight/src/app/join/[token]/actions.ts` (`"use server"`)
- Create: `greenlight/src/app/pending/page.tsx` (authed; "waiting for a role" + sign out)
- Modify: `greenlight/src/app/(app)/layout.tsx` (redirect `unassigned` → `/pending`)

**Interfaces:**
- Consumes: `describeInvite` (Task 2); RPCs `get_invite`, `accept_invite` (Task 1).
- `joinAction(token: string, formData: FormData): Promise<{ error?: string }>` — reads `full_name`,`email`,`password`; `supabase.auth.signUp({ email, password })`; on error return it; then `supabase.rpc('accept_invite', { p_invite_id: token, p_full_name })`; on error return it; then `redirect('/dashboard')` (the layout bounces to `/pending` if unassigned).

- [ ] **Step 1 (test-first, E2E-invalid): write the invalid-token check** in `tests/e2e/invite-flow.spec.ts` (full flow filled in Task 6; this assertion can land here):
```ts
test("invalid invite token shows an error state, not a form", async ({ page }) => {
  await page.goto("/join/00000000-0000-0000-0000-000000000000");
  await expect(page.getByText(/invalid|not valid|expired/i)).toBeVisible();
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
});
```
- [ ] **Step 2: Run to verify fail** — `npm run test:e2e -- invite` → FAIL (route 404).
- [ ] **Step 3: Implement `page.tsx`** — call `get_invite`; if `!valid` render the invalid state (no form); else render `JoinForm` with the invited-role text from `describeInvite`.
- [ ] **Step 4: Implement `join-form.tsx` + `actions.ts`** per the `joinAction` interface; surface duplicate-email and other Supabase errors inline (Review Focus).
- [ ] **Step 5: Implement `pending/page.tsx`** — server client `getUser` guard, message, sign-out button (reuse the sidebar sign-out pattern or a small client button).
- [ ] **Step 6: Guard the app layout** — in `(app)/layout.tsx`, after loading `profile`, `if (profile?.role === 'unassigned') redirect('/pending')`.
- [ ] **Step 7: Run the invalid-token test** — `npm run test:e2e -- invite` (invalid case) → PASS.
- [ ] **Step 8: Commit** — `git commit -m "feat(join): invite signup, pending state, unassigned guard"`.

---

### Task 5: Team / members admin page (`/team`)

**Files:**
- Create: `greenlight/src/app/(app)/team/page.tsx` (Server Component, lead-only guard)
- Create: `greenlight/src/app/(app)/team/team-client.tsx` (`"use client"`: member rows, invite creator, invite list)
- Create: `greenlight/src/app/(app)/team/actions.ts` (`"use server"`)
- Modify: `greenlight/src/components/layout/sidebar.tsx` (Team nav item, `marketing_lead` only)

**Interfaces:**
- Consumes: `ASSIGNABLE_ROLES`, `needsReviewerType`, `ROLE_LABELS`, `describeInvite`, `buildInviteUrl` (Task 2); RPCs `list_members`, `assign_role` (Task 1); `invites` table via RLS.
- `assignRoleAction(userId: string, role: string, reviewerType: string | null): Promise<{ error?: string }>` — calls `supabase.rpc('assign_role', ...)`, `revalidatePath('/team')`.
- `createInviteAction(role: string | null, reviewerType: string | null, label: string | null): Promise<{ error?: string; id?: string }>` — `insert into invites` via server client (RLS enforces lead), returns new `id`.
- `revokeInviteAction(id: string): Promise<{ error?: string }>` — `update invites set revoked = true where id = ...` (RLS enforces lead).

- [ ] **Step 1: Implement `page.tsx`** — load `profile`; `if (!isAdmin(profile?.role)) redirect('/dashboard')`; call `list_members` and select active (`revoked=false`) `invites`; pass to `TeamClient`.
- [ ] **Step 2: Implement `actions.ts`** per the three interfaces, each with a `getUser` guard; let the RPC/RLS do authorization.
- [ ] **Step 3: Implement `team-client.tsx`** — member table with a role `<select>` (`ASSIGNABLE_ROLES`) and, when `needsReviewerType`, a reviewer-type `<select>`; a "Create invite link" control (optional role + reviewer type + label) that on success shows the copyable `buildInviteUrl(window.location.origin, id)`; an invite list with a Revoke button.
- [ ] **Step 4: Add the Team nav item** to `sidebar.tsx` with `roles: ["marketing_lead"]`.
- [ ] **Step 5: Manual check** — as the lead, create an invite (copy link), change a member's role; as a non-lead, confirm `/team` redirects away. Record result.
- [ ] **Step 6: Commit** — `git commit -m "feat(team): member roles and invite management"`.

---

### Task 6: End-to-end invite flow test

**Files:**
- Modify: `greenlight/tests/e2e/invite-flow.spec.ts` (add the happy path next to the Task 4 invalid-token test)

**Interfaces:**
- Consumes: the running app (Playwright `webServer`), the lead `lead@greenlight.com` / `greenlight123`.

- [ ] **Step 1: Write the happy-path test.** As the lead: log in, go to `/team`, create an invite with **no preset role**, read the copyable link. Open it in a fresh context, register a unique `e2e+<ts>@greenlight.com` with a password. Assert the new user lands on `/pending`. Back as the lead, assign that user the `creator` role. Reload as the new user → `/dashboard` is now reachable (no `/pending`). Use unique emails per run so reruns don't collide.
```ts
// key assertions
await expect(newUserPage).toHaveURL(/\/pending/);
// after lead assigns 'creator':
await newUserPage.goto("/dashboard");
await expect(newUserPage).not.toHaveURL(/\/pending/);
```
- [ ] **Step 2: Run to verify** — `npm run test:e2e -- invite` → both tests PASS. (Depends on the "Confirm email off" prerequisite.)
- [ ] **Step 3: Full suite** — `npm test` (unit) and `npm run test:e2e` → all green.
- [ ] **Step 4: Commit** — `git commit -m "test(e2e): invite → join → assign-role flow"`.

---

## Notes for the executor

- The "Confirm email off" setting (Global Constraints) must be set before Tasks 4/6 can sign up with made-up emails. Confirm with the human partner first.
- Keep every new screen consistent with the existing Tailwind design system (reuse classes from `login-form.tsx`, `new-asset-form.tsx`, `sidebar.tsx`); copy wording is the builder's call.
