# Assignment 3 — Phase 3.1 (Greenlight): integration foundation + create/get review requests

Context: Greenlight is being INTEGRATED with Trilho (Luna Cunha's job-application tracker) over REST. Students ask Trilho for a review of a CV or cover letter; Greenlight runs the review with its approval engine and reports back. The API contract is `docs/integration/greenlight-api.yaml` (OpenAPI 3.1) with rules in `docs/integration/contract-notes.md`. Read them, plus CLAUDE.md, AGENTS.md (read the Next.js docs it points to before writing route handlers), SPEC.md, `src/lib/approval-engine/index.ts`, `src/types/index.ts`, `src/middleware.ts` and all `supabase/migrations/`. Branch: `feature/trilho-integration`.

This prompt covers only: foundation, `POST /api/v1/review-requests` and `GET /api/v1/review-requests/{id}`. Access links, the student's access, cancel and webhooks come in later prompts.

## Requirements
1. Save this prompt in `docs/prompts/` (create the folder if needed) as `01-trilho-integration-foundation.md`.
2. Docs: add a "Trilho integration" section to CLAUDE.md (what it is, where the contract is, the rules below) and a short `docs/integration/decisions.md` (numbered decisions with date, decision, why, alternatives).
3. Migration (next number after the last file in `supabase/migrations/`). WRITE it, DO NOT apply it — I apply it by hand to a separate development Supabase project.
   - New reviewer types `peer`, `career_service`, `mentor` (keep the existing ones).
   - A campaign "Trilho — applications" and an approval path with 3 steps: peer → career_service → mentor.
   - A table linking an asset to Trilho's request: external application id, external user id, display name, document type, job (company, role, job type, optional deadline), the per-request `sequence` counter (starts at 0), timestamps. At most one active request per external application + document type.
   - An idempotency table: key, calling system, request hash, stored response, created_at (24 h retention).
   - RLS enabled on the new tables; no policies for normal users (only the server integration code reads/writes them).
   - Never touch `audit_events` beyond what the existing code already allows.
4. `src/lib/supabase/admin.ts`: a service-role client, `import "server-only"`, reading `SUPABASE_SERVICE_ROLE_KEY`. Used ONLY by the integration code. Document it in CLAUDE.md as the single, isolated exception to "never bypass RLS", and why (Trilho calls without a user session).
5. `src/middleware.ts`: let `/api/v1/*` through without a session (their authentication is the API key). Nothing else becomes public. Add a test.
6. API key check: `Authorization: Bearer <key>` compared in constant time with `TRILHO_API_KEY`. Missing/wrong → 401 problem+json.
7. `POST /api/v1/review-requests`: validate the body with Zod exactly as the contract; `Idempotency-Key` required (same key + same body → the stored response; same key + different body → 409; 24 h); at most one active request per externalApplicationId + documentType (409); create the asset in the Trilho campaign WITHOUT a version (the student uploads the first version later) and its link row; respond 201 with the contract's ReviewRequest (status `awaiting_upload`, `sequence` 0). Do not write the job data into any field other users can see beyond what reviewers need.
   - If the current schema does not allow an asset without a version, STOP in the plan and tell me the options.
8. `GET /api/v1/review-requests/{id}`: 200 ReviewRequest; 404 for unknown ids (and for ids created with another system's key).
9. One pure function maps Greenlight's internal states to the contract: draft → awaiting_upload, in_review, changes_requested, approved, archived → cancelled; current step, step name, total steps, latest/approved version, sequence.
10. Errors as `application/problem+json` (type, title, status, detail) for 400, 401, 404, 409, 422, 500 and 503, as in the contract.
11. Env: add `SUPABASE_SERVICE_ROLE_KEY` and `TRILHO_API_KEY` to `.env.local.example` (names only). Do not open `.env.local`.
12. Tests (Vitest, first): API key check, Zod validation (contract examples pass, invalid bodies fail), idempotency (same/different body), active-request conflict, state mapping, middleware exception, and the route handlers with the existing Supabase mock. No test may call a real Supabase project.
13. Run `npm test`, `npm run lint` and `npm run build`. All existing tests must keep passing.

## Constraints
- TypeScript without `any`, Tailwind only, naming rules from CLAUDE.md.
- Never expose the service-role key to the client. Never log keys or Idempotency-Keys.
- Fictional data only.
- Do not apply migrations, do not commit, do not push. Report: files changed, the migration file, tests before/after, env vars I must set, decisions added, open points.

Baseline: 15 tests in 2 files, all passing. The next migration number is 0007.

## Addition (plan approval)
job.deadline is optional. If assets.launch_date is NOT NULL, a request without a deadline must not fail — use created date + 14 days as launch_date and record that as a decision. Otherwise leave it null.
