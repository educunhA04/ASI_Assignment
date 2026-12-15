# Assignment 3 — Phase 3.3 (Greenlight): webhooks to Trilho, cancel, audit trail

Context: read CLAUDE.md (Trilho integration), `docs/integration/greenlight-api.yaml` (the `webhooks` section, the cancel endpoint), `docs/integration/contract-notes.md`, `docs/integration/decisions.md` (D1–D21), migrations 0007–0008, `src/lib/integration/`, `src/lib/approval-engine/index.ts` and `src/app/(app)/assets/[id]/actions.ts`. Branch: `feature/trilho-integration`. Baseline: 119 tests passing, 8 pre-existing lint errors.

Goal: Greenlight tells Trilho about every change in a Trilho review, Trilho can cancel a review, and the audit trail shows what came from Trilho. Marketing assets behave exactly as today.

## Requirements
1. Save this prompt as `docs/prompts/03-trilho-webhooks-cancel.md`.
2. Events, ONLY for assets linked in `trilho_review_requests`: first upload and new versions → `new_version`; a step approved with more steps left → `step_changed`; changes requested → `changes_requested`; final approval → `approved`; cancel → `cancelled`. Body exactly as the contract's WebhookEvent (`eventId` unique, `type`, `sequence`, `occurredAt`, `reviewRequestId`, `externalApplicationId`, `data` with status, currentStep, totalSteps, currentStepName, version).
3. `sequence`: incremented atomically in the database together with the state change (one migration function if needed), so two events never share a number.
4. Signature exactly as the contract and as Trilho verifies it: headers `X-Greenlight-Timestamp` (unix seconds) and `X-Greenlight-Signature: sha256=<hex>` = HMAC-SHA256 of `<timestamp>.<raw body>` with `TRILHO_WEBHOOK_SECRET`. Add a test with a fixed secret, timestamp and body whose expected signature is computed independently in the test.
5. Delivery to `TRILHO_WEBHOOK_URL` after the user's response (Next.js `after()`; read the Next 16 docs first), up to 3 attempts, 3 s timeout each, retry only on network errors and 5xx (4xx is final). Never block the reviewer's action. Never log the secret or signatures; log eventId, type and status only.
6. `POST /api/v1/review-requests/{id}/cancel` (contract): API key; Idempotency-Key as in 3.1; 404 unknown/other system; 409 if approved or already cancelled; otherwise archive the asset (close the approval instance), close the link row, respond 200 with the ReviewRequest (status cancelled) and send `cancelled`.
7. After changes are requested, the student's next version resumes at the step that requested them — ONLY for Trilho assets. Marketing assets keep today's behaviour. Test both.
8. Audit trail: record the creation of a review request by Trilho (actor: the system user) and a cancel through the API, as new audit actions shown with readable labels in the audit trail page. `audit_events` stays append-only (no update/delete).
9. Fix the step names on the asset page: "Career Service" (not "Career_service"), "Peer", "Mentor".
10. Contract docs: fix the access-link URL example in `greenlight-api.yaml` to the real format (`/trilho/open?token=…`); in `contract-notes.md` close questions 2 and 4 with D13/D15, and note that an Idempotency-Key replay of access-links returns a NEW token with the original expiresAt (D14). Do not change any schema in the contract.
11. Migration `0009` only if needed — WRITE it, DO NOT apply it.
12. Env: add `TRILHO_WEBHOOK_URL` and `TRILHO_WEBHOOK_SECRET` to `.env.local.example` (names only). Do not open `.env.local`.
13. Docs: CLAUDE.md and decisions (next D numbers).
14. Tests (first, no real network/Supabase): each event type with its exact body and sequence; no event for marketing assets; signature test (item 4); retry on 5xx/network, no retry on 4xx, max 3; secret never in logs; cancel endpoint (401, 404, 409 approved/cancelled, 200, idempotent replay, event sent); resume-at-step for Trilho only; audit actions; step labels.
15. Run `npm test`, `npm run lint` (no new errors) and `npm run build`.

## Constraints
- TypeScript without `any`, Tailwind only, CLAUDE.md rules. Admin client only in the integration folders.
- Fictional data only.
- Do not apply migrations, do not commit, do not push. Report: files changed, migration (if any), tests before/after, env vars, decisions, manual checks, open points.
