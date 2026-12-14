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
