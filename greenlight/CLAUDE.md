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
| `src/lib/supabase/` | `client.ts` (browser), `server.ts` (SSR / Server Actions) and `admin.ts` (service role, integration only) — no business logic |
| `src/lib/integration/` | Trilho integration: API-key auth, Zod schemas, idempotency, problem+json, state mapping |
| `src/app/api/v1/` | Versioned REST API for external systems (Trilho) — see "Trilho integration" |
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

## Trilho integration

Trilho is a students' job-application tracker. Students ask Trilho to review a CV, cover letter or portfolio; Trilho calls Greenlight's REST API, Greenlight runs the review through its approval engine (Peer → Career Service → Mentor) and reports back. Trilho never logs in.

- **Contract:** `docs/integration/greenlight-api.yaml` (OpenAPI 3.1, the official copy) + `docs/integration/contract-notes.md`. Neither changes without the other side. Decisions: `docs/integration/decisions.md`. Prompts: `docs/prompts/`.
- **Code:** routes in `src/app/api/v1/` and `src/app/trilho/`, logic in `src/lib/integration/`, contract types in `src/types/trilho.ts`, schema in `supabase/migrations/0007_trilho_integration.sql`, `0008_trilho_student_access.sql` and `0009_trilho_webhooks_cancel.sql`. Dev reviewers: `docs/integration/dev-seed-reviewers.sql` (run by hand, not a migration). Env: `TRILHO_API_KEY`, `APP_BASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TRILHO_WEBHOOK_URL`, `TRILHO_WEBHOOK_SECRET`.
- **Authentication:** `Authorization: Bearer <key>` compared in constant time with `TRILHO_API_KEY` (`src/lib/integration/api-key.ts`). `src/middleware.ts` lets through without a session exactly `/api/v1/*`, `/trilho/open` and `/trilho/expired`; nothing else is public.
- **Service-role client — the single, isolated exception to "never bypass RLS":** `src/lib/supabase/admin.ts` (`import "server-only"`, reads `SUPABASE_SERVICE_ROLE_KEY`). It exists because Trilho, and a student opening an access link, arrive without a user session, so there is no user for RLS to evaluate. Only `src/lib/integration/`, `src/app/api/v1/` and `src/app/trilho/open/` may import it (ESLint `no-restricted-imports` enforces this). Never import it in Server Components, Server Actions or client code, and never expose the key.
- **Tables:** `trilho_review_requests` (asset ↔ Trilho request, job data), `idempotency_keys` and `trilho_access_links` have RLS enabled with **no policies**; only the integration code reads/writes them. Job data stays there. The asset only shows document type, display name and deadline.
- **Student access (0008):** `POST /api/v1/review-requests/{id}/access-links` returns `${APP_BASE_URL}/trilho/open?token=…`. The token is 32 random bytes; only its SHA-256 is stored, it expires after 15 min and is reusable until then. An idempotent replay mints a fresh token with the original `expiresAt`. `GET /trilho/open` (public route handler) validates the token, finds or creates the student's account (`src/lib/integration/student-session.ts`: deterministic `trilho-student-…@example.com`, role `creator`, `users.source = 'trilho'` + `external_user_id`, `app_metadata.source = 'trilho'`, no password, no email) and starts the session on the server with `generateLink` + `verifyOtp`, then redirects to `/assets/<id>`. Any failure → `/trilho/expired` with no details.
- **Student RLS:** restrictive policies in 0008, each `not is_trilho_student() or <own rows>`, so other roles keep exactly their previous access. A student reads/writes only their own Trilho assets, versions and approval instances; reads (never writes) comments and decisions on them; reads only their asset's path and steps; sees no campaigns, invites or audit events (may only insert audit events on their own assets); uploads to storage only under `<their user id>/`. Never weaken these with a permissive policy; RLS is the boundary, the reduced sidebar and the middleware redirect (students only get `/assets/<uuid>`) are UX.
- **Student UI:** `isTrilhoStudent()` (`src/lib/accounts/system-users.ts`). Uploads go through `uploadDocumentAction`: version 1 routes with `routeAssetOnOwnPath` (the asset's own Trilho path, never `routeAsset`); later versions only after `changes_requested`; approved is read-only. The Trilho system user is hidden from the team list (`visibleMembers`). The asset page shows "Feedback from reviewers" (the current instance's `step_decisions`, attributed to the step, never a person) only on the Trilho path, via `loadReviewerFeedback()` (`src/lib/integration/reviewer-feedback.ts`, D28).
- **Webhooks (0009, D22–D24):** every change to a Trilho review sends a signed event to `TRILHO_WEBHOOK_URL`: `new_version`, `step_changed`, `changes_requested`, `approved` and `cancelled`.
  - Server Actions emit only through `emitTrilhoEvent()` (`src/lib/integration/webhooks.ts`), which calls the SECURITY DEFINER RPC `record_trilho_event` with the user's client. It returns null for marketing assets, which send nothing, so never use the admin client for this.
  - The sequence is taken in the database by `trilho_append_event()` together with the event row in `trilho_webhook_events`, which is append-only.
  - The body is built only by `buildWebhookEvent()` (via `toReviewRequest()`), and delivery happens in `after()`: up to 3 attempts, a 3 s timeout, retries only on network errors and 5xx.
  - An event must never block or fail the user's action.
  - Signature: `sha256=` + HMAC-SHA256 of `<timestamp>.<raw body>`.
- **Cancel (D25):** `POST /api/v1/review-requests/{id}/cancel` → `cancel_trilho_review_request()` archives the asset, sets instances to `cancelled`, closes the link, writes the audit event and takes the sequence, all in one transaction. 409 if approved or cancelled.
- **Resume (D26):** a Trilho re-upload resumes at the step that requested changes (`newVersionInstanceUpdate`); marketing assets restart at step 1.
- **Audit (D27):** `trilho_review_requested` and `trilho_cancelled` (actor: the system user), labelled in `src/lib/audit/action-labels.ts`. Audit metadata never holds job data.
- **Isolation:** the Trilho campaign and approval path carry a `system_key`; `routeAsset` and the asset submit form ignore rows with a `system_key`.
- **Rules:** validate bodies with Zod exactly as the contract; every error is `application/problem+json` (`src/lib/integration/problem.ts`); every POST needs `Idempotency-Key` (24 h, stored hashed); a system only sees its own review requests (others → 404); the contract status comes only from `toReviewRequest()` in `review-request-state.ts`; never log API keys, Idempotency-Keys, request bodies, access-link tokens or URLs that contain them, the webhook secret, signatures or webhook bodies (log eventId, type and status only).

## What NOT to build in this MVP

- Email / push notifications
- In-app creative editing
- External studio portal
- Calendar view
- Any publishing or scheduling feature
