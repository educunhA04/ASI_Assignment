# Trilho integration: decisions

Greenlight-side decisions for the Trilho integration. The contract itself is `greenlight-api.yaml` + `contract-notes.md`.

## D1. A review request is an asset with no version, in `draft`
- **Date:** 2026-12-14
- **Decision:** `POST /review-requests` creates an asset in the Trilho campaign with `status = 'draft'` and no `asset_versions` row. `draft` maps to `awaiting_upload`. The student uploads version 1 later.
- **Why:** the schema already allows this (`asset_versions` points to `assets`, never the other way round). It answers contract open question 1 (no file in the create request).
- **Alternatives:** a placeholder version (fake file, and it would break "one living version"); a separate pre-asset table (two models of the same thing).

## D2. A fictional system user owns integration rows
- **Date:** 2026-12-14
- **Decision:** migration 0007 creates "Trilho integration (system)" (`99999999-…-0001`, `role = 'unassigned'`, no password). It is the `submitted_by` / `created_by` of the Trilho asset, campaign and path.
- **Why:** those columns are NOT NULL FKs to `public.users`, and Trilho calls without a user.
- **Alternatives:** making the columns nullable (weakens existing invariants); using a real admin (wrong attribution).

## D3. `system_key` isolates integration-owned campaigns and paths
- **Date:** 2026-12-14
- **Decision:** `campaigns.system_key` and `approval_paths.system_key` (unique, null for normal rows). `routeAsset` and the asset submit form ignore rows that have one. The integration looks rows up by key, not by UUID.
- **Why:** `routeAsset` picks the first path, or the first "price" path, among all paths. Adding a third path could reroute marketing assets.
- **Alternatives:** hard-coding UUIDs in the engine; filtering by name.

## D4. Service-role client only for the integration
- **Date:** 2026-12-14
- **Decision:** `src/lib/supabase/admin.ts` (`server-only`) is the single exception to "never bypass RLS". It may only be imported from `src/lib/integration/` and `src/app/api/v1/`, enforced by ESLint.
- **Why:** there is no user session for RLS to check. The API key is the authentication.
- **Alternatives:** minting a JWT for a system user and going through RLS (more moving parts, and it still needs policies for the system user); SECURITY DEFINER RPCs callable by `anon` (puts the API surface in the database).

## D5. Atomic creation through an RPC
- **Date:** 2026-12-14
- **Decision:** `create_trilho_review_request()` inserts the asset and the link row in one transaction. It can only be executed by `service_role`.
- **Why:** supabase-js has no client transactions. A failed link insert must not leave an orphan asset.
- **Alternatives:** two inserts with a compensating delete (not atomic if the process dies in between).

## D6. "One active request" lives in the database
- **Date:** 2026-12-14
- **Decision:** a partial unique index on `(client_system, external_application_id, document_type) where closed_at is null`. A trigger on `assets` sets `closed_at` when the status becomes `approved` or `archived`. A `23505` becomes `409`.
- **Why:** race-free, and it stays correct when approval happens in the normal reviewer UI.
- **Alternatives:** check-then-insert in code (races); a status column copied onto the link table (two sources of truth).

## D7. How idempotency works
- **Date:** 2026-12-14
- **Decision:** the key is stored as a SHA-256 hash per calling system. The request hash is SHA-256 of the body as canonical JSON (sorted keys). 201 and 409-active responses are stored and replayed. On 5xx the reservation is deleted so the client can retry with the same key. An in-progress row older than 60 s counts as abandoned and is taken over. Rows older than 24 h count as expired and are deleted on each POST.
- **Why:** contract ("same key + same body → original response; different body → 409; 500/503 safe to retry with the same key"), and "never log or expose keys".
- **Alternatives:** storing the raw key; hashing the raw bytes (whitespace would make the "same" body look different); a pg_cron cleanup (still an option, see open points).

## D8. The review-request id is the link row's UUID
- **Date:** 2026-12-14
- **Decision:** `id` = `trilho_review_requests.id`. An id that is not a UUID returns 404 without a query.
- **Why:** it does not expose the internal asset id, and it avoids a Postgres cast error (500) on ids like `rr_7d1e0c94`.
- **Alternatives:** a prefixed id (`rr_…`) stored in its own column.

## D9. Step names come from the reviewer type
- **Date:** 2026-12-14
- **Decision:** `peer` → "Peer review", `career_service` → "Career Service review", `mentor` → "Mentor review". Other types are title-cased with " review" appended.
- **Why:** `approval_steps` has no name column, and the contract examples use these names.
- **Alternatives:** a `name` column on `approval_steps`.

## D10. Where job data lives, and the launch date
- **Date:** 2026-12-14
- **Decision:** company, role and job type are stored only in `trilho_review_requests`, which is RLS-locked. The asset name is `"<Document type> — <displayName>"`. `assets.launch_date` = `job.deadline`, which reviewers need for at-risk ordering. `job.deadline` is optional and `assets.launch_date` is nullable (0001_init.sql), so without a deadline `launch_date` stays null. No "created + 14 days" fallback is needed.
- **Why:** do not spread job data into fields every authenticated user can read.
- **Alternatives:** putting company and role into the asset name (visible to everyone); a synthetic deadline.

## D11. Unknown request fields are stripped
- **Date:** 2026-12-14
- **Decision:** the Zod objects use the default (strip) mode. Known fields are validated exactly as the contract says (lengths, enum, `YYYY-MM-DD` date). The first issue becomes the 422 `detail`.
- **Why:** the versioning policy says new optional request fields are additive in v1.
- **Alternatives:** strict objects (an older Greenlight would reject a newer Trilho).

## D12. API key check
- **Date:** 2026-12-14
- **Decision:** both values are hashed with SHA-256, then compared with `crypto.timingSafeEqual`. There is one environment variable per calling system (`TRILHO_API_KEY`). If it is not set, every request gets 401 (fail closed).
- **Why:** constant time, and no length leak.
- **Alternatives:** a plain `===`; keys stored in the database.

## D13. Access links: hashed, 15 minutes, reusable until they expire
- **Date:** 2026-12-14
- **Decision:** `POST /review-requests/{id}/access-links` creates a 32-byte random token (base64url), stores only its SHA-256 in `trilho_access_links` with `expires_at = now + 15 min`, and returns `${APP_BASE_URL}/trilho/open?token=…`. Opening does not consume the row. An `approved` review gets a link (the portal is read-only); a `cancelled` (archived) one gets `409`. Unknown or another system's id → `404`. Answers contract open question 4 with Trilho's proposal.
- **Why:** a leaked database row cannot be turned into a working link; students who reload or open the link twice are not locked out.
- **Alternatives:** single-use links (a reload or a link preview would burn them); signed JWT links (cannot be revoked by deleting a row).

## D14. Idempotent replay of an access link mints a fresh token
- **Date:** 2026-12-14
- **Decision:** for a `201` the idempotency store keeps only `{ expiresAt }`. A replay with the same key creates a new token row with the **original** `expiresAt` (never extended) and returns `{ url, expiresAt }`. The request hash is computed from the target review request, so the same key on another id → `409`.
- **Why:** "raw token never stored" outranks a byte-identical replay. The replay has the same meaning: a link to the same document that stops working at the same moment.
- **Alternatives:** storing the URL for 24 h (a raw token at rest); refusing replays.

## D15. One deterministic student account per external user
- **Date:** 2026-12-14
- **Decision:** the account is created on the first open, not on review-request creation. Email `trilho-student-<first 32 hex of sha256("trilho:<externalUserId>")>@example.com`, no password, confirmed, role `creator`, `users.source = 'trilho'`, `users.external_user_id`, and `app_metadata.source = 'trilho'`. A partial unique index on `(source, external_user_id)` and the deterministic email make a second account impossible, even under concurrent first opens. Answers contract open question 2.
- **Why:** `externalUserId` may contain characters an email cannot, and must not be exposed; `app_metadata` is writable only by the service role, so the middleware can trust it without a query.
- **Alternatives:** a random email stored on the link row (needs a lookup and can race); a new role `student` (touches every role check and the `users_role_check` constraint).

## D16. Session started on the server with generateLink + verifyOtp
- **Date:** 2026-12-14
- **Decision:** `/trilho/open` calls `auth.admin.generateLink({ type: "magiclink" })` (no email is sent) and immediately `auth.verifyOtp({ type: "magiclink", token_hash })` on the cookie-bound server client, then redirects `303` to `/assets/<id>` with `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. Every failure (bad/expired token, cancelled review, auth error) shows `/trilho/expired` with no details.
- **Why:** a real Supabase session means every later request goes through RLS as the student; no custom JWT signing.
- **Alternatives:** minting our own JWT with the project secret; a long-lived portal cookie checked by our own code (a second auth system).

## D17. Student RLS as restrictive policies
- **Date:** 2026-12-14
- **Decision:** migration 0008 adds `AS RESTRICTIVE` policies of the form `not is_trilho_student() or <own rows>`, with SECURITY DEFINER helpers (`is_trilho_student`, `trilho_student_owns_asset/_version/_instance`). Existing permissive policies are untouched. Storage writes in the `assets` bucket are limited to the first folder `= auth.uid()`, which is the path the existing upload code already uses (`<user.id>/<assetId>/<ts>.<ext>` and `<user.id>/<ts>.<ext>`).
- **Why:** restrictive policies are ANDed with the permissive ones, so for every non-student they are `true`: existing roles keep exactly their access, provably, without rewriting policies.
- **Alternatives:** rewriting every permissive policy with role checks (large diff, easy to change existing access by mistake).

## D18. The first upload routes through the asset's own path
- **Date:** 2026-12-14
- **Decision:** `routeAssetOnOwnPath()` reads `assets.approval_path_id` (set by `create_trilho_review_request`) and starts the approval there. `routeAsset()` (automatic selection, ignores system paths, D3) is never used for Trilho assets. `studentUploadMode()` decides: `draft` + no version → version 1; `changes_requested` → new version; anything else read-only.
- **Why:** the Trilho path is a system path and is invisible to automatic selection by design.
- **Alternatives:** letting `routeAsset` accept system paths (re-opens the D3 problem).

## D19. Students read comments but do not write them
- **Date:** 2026-12-14
- **Decision:** RLS blocks comment and step-decision inserts for students; the UI hides the comment box and `addCommentAction` refuses them.
- **Why:** the requirement is "upload versions and read comments"; conversation happens through new versions.
- **Alternatives:** allowing replies on their own versions.

## D20. Students only see their own document pages
- **Date:** 2026-12-14
- **Decision:** the sidebar shows only "My documents". The middleware sends a student (recognised by `app_metadata.source`) on any path other than `/assets/<uuid>` to their most recent asset, or to `/trilho/expired` if they have none. Other users get no extra query.
- **Why:** empty dashboards are confusing. RLS remains the security boundary; this is UX.
- **Alternatives:** per-page checks (easy to forget on a new page).

## D21. The system user is hidden from the team list by id
- **Date:** 2026-12-14
- **Decision:** `visibleMembers()` drops `TRILHO_SYSTEM_USER_ID` (`99999999-…-0001`). Students stay listed.
- **Why:** it cannot log in and must never get a role assigned by mistake.
- **Alternatives:** filtering in `list_members()` (a SQL change for a display rule).

## D22. Events are recorded through a SECURITY DEFINER RPC, not the admin client
- **Date:** 2026-12-15
- **Decision:** after a reviewer decision or a student upload, the Server Action calls `record_trilho_event(asset_id, type)` (migration 0009) with the user's own client, through `emitTrilhoEvent()` in `src/lib/integration/webhooks.ts`. The function returns `null` when the asset has no `trilho_review_requests` row, so marketing assets never produce an event. Otherwise it checks three things. The caller must be a reviewer, a `marketing_lead`, the student who owns the review, or the service role. The type must match the asset's state (`new_version`/`step_changed` → `in_review`, `changes_requested`, `approved`, `cancelled` → `archived`). `approved` and `cancelled` may be recorded only once. The type comes from the engine's result: `advanced` → `step_changed`, `fully_approved` → `approved`.
- **Why:** reviewers and students cannot read the RLS-locked link table, and CLAUDE.md forbids the service-role client in Server Actions. The state check means a caller cannot report something that did not happen.
- **Alternatives:** importing the admin client into actions (breaks the isolation rule); triggers on `assets` and `approval_instances` (the engine writes in several statements and in an order that would snapshot half-finished state).

## D23. Sequence numbers and the event record
- **Date:** 2026-12-15
- **Decision:** `trilho_append_event()` runs `UPDATE trilho_review_requests SET sequence = sequence + 1 … RETURNING` (a row lock), inserts the event into the append-only `trilho_webhook_events` (`id` = `eventId`, `unique (review_request_id, sequence)`), and returns the state right after the event, all in one transaction. The webhook body and the cancel response are built from that state by `toReviewRequest()`. `ReviewRequest.sequence` (GET) is therefore always the last event's sequence.
- **Why:** two events can never share a number, and an event's `data` is consistent with its `sequence`. For cancel, the state change itself is in the same transaction (D25). For reviewer and student actions, the engine's writes are separate supabase-js statements with no transaction, so the RPC runs right after them. If it fails, nothing is sent and Trilho reconciles with GET.
- **Alternatives:** a Postgres `SEQUENCE` (one global counter, while the contract wants a counter per review request); `max(sequence) + 1` in code (races).

## D24. Delivery: after(), 3 attempts, re-signed each time
- **Date:** 2026-12-15
- **Decision:** `scheduleWebhook()` hands delivery to Next's `after()`, so it runs after the response is sent. There are up to 3 attempts, each with a 3 s `AbortSignal.timeout`, and backoff of 0.5 s then 1 s. Only network errors, timeouts and `5xx` are retried; any other status is final. Every attempt gets a fresh `X-Greenlight-Timestamp` and `X-Greenlight-Signature: sha256=<hex HMAC-SHA256("<ts>.<raw body>", TRILHO_WEBHOOK_SECRET)>`; the `eventId` and body stay the same. Logs contain only `eventId`, `type`, status and attempt number. Delivery results are not stored. If `TRILHO_WEBHOOK_URL` or `TRILHO_WEBHOOK_SECRET` is missing, the event is recorded but only logged as `not_configured`.
- **Why:** a reviewer's action must never wait on Trilho or fail because of it. Re-signing keeps retries inside Trilho's 5-minute window. GET reconciliation (contract) covers events that are lost after 3 attempts.
- **Alternatives:** a durable queue or cron redelivery from `trilho_webhook_events` (more moving parts; an open point); sending inside the action (blocks the reviewer).

## D25. Cancel is one database transaction; instances get `cancelled`
- **Date:** 2026-12-15
- **Decision:** `POST /review-requests/{id}/cancel` calls `cancel_trilho_review_request(id, client_system)` (service role only). In one transaction it locks the link row, returns `not_found` or `final` (approved or archived → `409`), and otherwise:
  - archives the asset;
  - sets non-approved approval instances to the new status `cancelled` with `completed_at`;
  - sets `closed_at`;
  - writes the `trilho_cancelled` audit event;
  - takes the next sequence for the `cancelled` event.
  
  Idempotency works as in D7: the `200` and `409` are stored, and a replay returns the stored response without a second event. The event is scheduled before the response is stored, so it is sent even if storing fails.
- **Why:** concurrent cancels or a cancel racing a final approval cannot both win. Without `cancelled`, an `in_progress` instance could still be approved, because `assertReviewerCanDecide` only checks the instance status.
- **Alternatives:** reusing `changes_requested` for the instance (a student could upload again); several supabase-js calls (not atomic).

## D26. Trilho re-uploads resume at the step that requested changes
- **Date:** 2026-12-15
- **Decision:** `newVersionInstanceUpdate(pathSystemKey)` (approval engine) leaves `current_step` alone for the `trilho_document_review` path, where it is still the step that requested changes. Every other path restarts at step 1 as before. `storeNewVersion` reads the asset's path `system_key` to decide. This implements the proposal in contract open question 3.
- **Why:** the requirement, and Trilho's proposal. Marketing behaviour is unchanged and tested.
- **Alternatives:** a per-path setting column (more than needed for one path).

## D27. Audit actions for Trilho, with the system user as actor
- **Date:** 2026-12-15
- **Decision:** two new `audit_events.action` values (0009 widens the check constraint; no row is ever updated or deleted). `trilho_review_requested` is written by `create_trilho_review_request()` in the same transaction as the asset. `trilho_cancelled` is written by the cancel function. The actor is "Trilho integration (system)" (`99999999-…-0001`). The metadata holds only `client_system`, `review_request_id` and `document_type`, never job data, because every reviewer can read the audit trail. The labels live in `src/lib/audit/action-labels.ts`: "Review requested (Trilho)" and "Cancelled by Trilho".
- **Why:** reviewers can see what came from Trilho, and the audit trail stays append-only.
- **Alternatives:** reusing `archived` for cancel (hides who cancelled); inserting the audit row from TypeScript after the RPC (not atomic).

## D28. Reviewer feedback on Trilho assets comes from step decisions, attributed to the step
- **Date:** 2026-12-15
- **Decision:** the asset page shows a "Feedback from reviewers" section above the comments, but only when the current approval instance's path has `system_key = 'trilho_document_review'`. That is the same signal `storeNewVersion` uses (D26), and every Trilho asset, and only a Trilho asset, is routed on that path (`create_trilho_review_request()`; `routeAsset` ignores paths with a `system_key`). It lists the `step_decisions` of the current instance, newest first, with the step name from `reviewerTypeLabel()`, "Approved" / "Changes requested", the comment when there is one, and the date. `loadReviewerFeedback()` (`src/lib/integration/reviewer-feedback.ts`) runs with the user's own client and selects only `id, step_order, decision, comment, decided_at`: no `reviewer_id` and no join to `users`. The step is shown as the author. Marketing assets get `null` and render nothing; their page is unchanged.
- **Why:** the "Request changes" text is stored in `step_decisions.comment`, not in `comments`, so the student never saw why changes were requested. Students cannot read `public.users`, and Trilho reviews are anonymous to the student by design. No migration was needed: `step_decisions` has the permissive "authenticated read" policy (0001), ANDed with the restrictive "trilho student: read own decisions" (0008, `trilho_student_owns_instance()`). A student therefore reads only the decisions on their own instance, and reviewers and the lead read them as before. The path and its `system_key` are already readable by the student under "trilho student: own paths".
- **Alternatives:** copying the decision comment into `comments` when changes are requested (duplicates data and needs a write path students' RLS forbids anyway); reading `trilho_review_requests` to detect a Trilho asset (RLS-locked with no policies, so it needs a SECURITY DEFINER RPC or the admin client in a Server Component, which is forbidden); showing the reviewer's name to reviewers only (two code paths for little value).
