# Greenlight — CLAUDE.md

Rules for building this codebase with an LLM agent.

## Product context

Greenlight is a review-and-approval hub for retail marketing teams. The killer feature is the approval flow: one living version per asset, customisable approval paths, and an immutable audit trail. See SPEC.md for full details.

## Stack

Next.js 15 · App Router · TypeScript · Tailwind CSS · Supabase (PostgreSQL + Auth + Storage) · Vitest · Playwright

## Hard rules

1. **Always use TypeScript.** No `any` types. Define shared types in `src/types/`.
2. **Never bypass Row Level Security.** All DB access goes through the Supabase client, never the service role key in client-side code.
3. **Audit trail is immutable.** The `audit_events` table has no UPDATE or DELETE — never write code that tries to modify audit events.
4. **Approval state lives server-side.** The approval engine (`src/lib/approval-engine/`) runs in Server Actions or API routes only — never expose state transitions directly to the client.
5. **One living version per asset.** When a new version is uploaded, the previous version's `is_current` flag is set to false in the same transaction.
6. **Verify before accepting.** After every code change, run `npm run dev` and check the affected screen manually. For logic changes, run `npm test`.

## Code conventions

- Server Components by default; add `"use client"` only when needed (event handlers, hooks).
- Supabase client: use `src/lib/supabase/server.ts` in Server Components and Actions; `src/lib/supabase/client.ts` in Client Components.
- Tailwind only — no CSS modules, no inline styles.
- No comments unless the WHY is non-obvious.
- Error boundaries on all pages; never let an unhandled error reach the user as a blank screen.

## Folder ownership

| Folder | What goes here |
|---|---|
| `src/lib/approval-engine/` | State machine: route asset to first step, advance on approve, return on request-changes, detect at-risk |
| `src/lib/supabase/` | `client.ts` (browser) and `server.ts` (SSR / Server Actions) only — no business logic |
| `src/types/` | Shared interfaces: `Asset`, `AssetVersion`, `Campaign`, `ApprovalPath`, `ApprovalStep`, `AuditEvent`, `User` |
| `src/components/ui/` | Primitive, stateless components only (Button, Badge, Card, StatusChip) |
| `tests/unit/` | Vitest tests for approval-engine logic |
| `tests/e2e/` | Playwright tests for critical flows: submit asset, approve, request changes, dashboard filters |

## Naming

- DB tables: `snake_case`, plural (`approval_paths`, `audit_events`)
- React components: `PascalCase`
- Server Actions: `camelCase` with `Action` suffix (`submitAssetAction`, `approveStepAction`)
- Files: `kebab-case`

## MVP screens (build in this order)

1. Login
2. Dashboard (`/dashboard`) — metric cards + asset list
3. Campaign list (`/campaigns`) + Campaign detail
4. Asset review (`/assets/[id]`) — file viewer, version selector, approval stepper, comments, Approve / Request changes
5. Approval paths (`/approval-paths`) — list and simple create/edit
6. Audit trail (`/audit-trail`) — read-only event log

## What NOT to build in this MVP

- Email / push notifications
- In-app creative editing
- External studio portal
- Calendar view
- Any publishing or scheduling feature
