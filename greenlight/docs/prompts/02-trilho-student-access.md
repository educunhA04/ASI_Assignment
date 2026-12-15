# Assignment 3 — Phase 3.2 (Greenlight): student access via Trilho access links

Context: read CLAUDE.md (Trilho integration section), `docs/integration/greenlight-api.yaml`, `docs/integration/contract-notes.md`, `docs/integration/decisions.md` (D1–D12), `supabase/migrations/0007_trilho_integration.sql`, `src/lib/integration/`, `src/middleware.ts`, `src/lib/approval-engine/index.ts`, the asset review page `src/app/(app)/assets/[id]/` and the RLS policies in `0001_init.sql`. Branch: `feature/trilho-integration`. Baseline: 78 tests passing.

Goal: when a student clicks "View comments in Greenlight" in Trilho, Trilho asks for an access link; the link opens Greenlight already signed in as that student, on their document, where they can upload versions and read comments — and they can see nothing else.

## Requirements
1. Save this prompt as `docs/prompts/02-trilho-student-access.md`.
2. Migration `0008` (WRITE only, DO NOT apply — I apply it by hand to the dev project):
   - Access-link table: id, review request id (FK, cascade), token hash (SHA-256; raw token never stored), expires_at, created_at. RLS on, no policies.
   - On `public.users`: mark accounts created by the integration (e.g. `source` = 'trilho' and `external_user_id`), nullable for everyone else.
   - RLS: a Trilho student can read/write only their own Trilho assets (linked through `trilho_review_requests.external_user_id`), those assets' versions and comments, and nothing else (no other assets, campaigns, team, audit trail). Existing roles keep exactly their current access.
3. `POST /api/v1/review-requests/{id}/access-links` (contract): API key auth; `Idempotency-Key` as in 3.1; 404 unknown or other system; 409 for a cancelled (archived) review; otherwise create a 32-byte random token, store its hash with `expires_at` = now + 15 min, and respond 201 `{ url, expiresAt }` with `url = ${APP_BASE_URL}/trilho/open?token=<token>`. Links are reusable until they expire. Never log the token or the URL.
4. Public route `/trilho/open` (outside the session middleware, like `/api/v1`): validate the token (hash match, not expired); find or create the student's account — fictional email derived from `externalUserId` on `example.com`, role `creator`, marked as Trilho, never `unassigned`, no password, no email sent; start a session server-side using the Supabase admin API (generate a magic link and verify it on the server; do not send emails); redirect to `/assets/<assetId>`. Invalid/expired token → a clear page "This link has expired. Open it again from Trilho." (no details).
5. Asset page for a Trilho student:
   - If the asset has no version yet: "Upload your document" → creates version 1 and routes the asset through ITS OWN Trilho approval path (already set on the asset), not the engine's automatic path selection (which ignores system paths, D3).
   - Approved review: read-only.
   - Reduced sidebar for Trilho students (only their document; no dashboard, campaigns, team, audit trail). Security comes from RLS, not from hiding links.
6. Hide the system user (and only it) from the team list.
7. `docs/integration/dev-seed-reviewers.sql` (NOT a migration; I run it by hand): three fictional reviewers on `example.com` with password `greenlight123` and reviewer types `peer`, `career_service`, `mentor`; safe to run twice.
8. Env: add `APP_BASE_URL` to `.env.local.example` (name only). Do not open `.env.local`.
9. Docs: update CLAUDE.md (student access, RLS rules, the public `/trilho/open` route) and add decisions to `docs/integration/decisions.md`.
10. Tests (Vitest, first; no real Supabase): token creation and hashing, expiry, reuse within 15 min, 404/409 cases, idempotency on the access-link POST, `/trilho/open` (valid → account found or created once, redirect; expired/invalid → expired page; never creates a second account for the same externalUserId), first-upload routing uses the asset's own path, team list hides the system user, middleware lets `/trilho/open` through and still protects everything else. Write the RLS policies so I can check them by hand, and list the manual checks in the report.
11. Run `npm test`, `npm run lint` (no new errors) and `npm run build`.

## Not in this prompt (phase 3.3)
Webhooks to Trilho, cancel endpoint, returning to the step that requested changes, audit events for the integration.

## Constraints
- TypeScript without `any`, Tailwind only, CLAUDE.md naming rules. The admin client stays inside `src/lib/integration/` and `src/app/api/v1/` (+ the `/trilho/open` route, update the ESLint rule for it).
- Fictional data only. Never log tokens, URLs with tokens, or keys.
- Do not apply migrations, do not commit, do not push. Report: files changed, migration file, tests before/after, env vars, decisions, manual checks (including RLS), open points.

## Additions agreed during planning
- Idempotent replay of the access-link POST mints a fresh token that keeps the ORIGINAL `expiresAt`; only `{ expiresAt }` is stored for the key (the raw token is never at rest).
- Trilho students can read comments on their own document but not post them.
- Trilho students who open any other (app) route (dashboard, campaigns, audit trail, team, approval paths, settings) are redirected to their most recent Trilho asset instead of seeing empty pages. Add a test.
- Before writing the storage.objects policy, check the exact path the existing upload code uses in the assets bucket. Write the student policy to match that real path (if it is not `<auth.uid()>/...`, adapt the policy, not the upload code) and say which path it is in the report.
