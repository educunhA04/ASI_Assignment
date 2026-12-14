# Greenlight contract notes

Companion to [`greenlight-api.yaml`](greenlight-api.yaml) (v1.0.0). The YAML is the contract; this page explains the lifecycle and the ordering rules.

## When a review is requested

Reviews are requested on **Draft** applications, before they are sent. "Draft" is a status before "Sent", with no date sent yet: see US17 in `SPEC.md` and decision 054. A draft's optional deadline maps to `job.deadline`.

At most one active review (not `approved` or `cancelled`) per application + document type. A new one may be created after the previous one is approved or cancelled.

## Status lifecycle

| From | Event | To |
|---|---|---|
| (none) | `POST /review-requests` (no event) | `awaiting_upload` |
| `awaiting_upload` | `new_version` (version 1) | `in_review`, step 1 |
| `in_review` | `step_changed` (a step approved, next step starts) | `in_review`, step + 1 |
| `in_review` | `changes_requested` | `changes_requested` |
| `changes_requested` | `new_version` | `in_review`, back at the step that requested changes (proposal) |
| `in_review` (last step) | `approved` | `approved` (`data.version` = approved version) |
| any active status | `cancelled` (by Trilho through the API, or by a Greenlight admin) | `cancelled` |

- One reviewer per step in v1.
- **Terminal statuses:** nothing moves a review request out of `approved` or `cancelled`. An event that would do so is ignored.
- Greenlight sends `cancelled` also when Trilho itself cancelled through the API.

## Duplicates and ordering

1. **Duplicates:** an `eventId` Trilho already processed → `204`, no change.
2. **Order:** each event has a `sequence`, strictly increasing per review request. Trilho stores the last applied `sequence` and ignores (`204`, no change) any event with a `sequence` lower than or equal to it. `occurredAt` is information only and is not used for ordering.
3. **Unknown event type:** `204`, no change (new types are additive in v1).
4. Retries: Greenlight retries only on timeouts and `5xx`, with backoff. `4xx` is final.

**Trilho's implementation choices** (inside the contract; US18, R13, R14, decision 055):
- A known event `type` with an unknown `data.status` → `204`, no change (same tolerance as an unknown type).
- A known `reviewRequestId` whose `externalApplicationId` is not the application Trilho stored for it → `404`, no change.
- The signature is checked before the body is parsed: an unsigned request with an invalid body gets `401`, not `400`.
- An event for a review Trilho has not stored yet → `404` (final). See open question 7.

## Reconciliation with GET

Webhooks are the normal path. Trilho calls `GET /review-requests/{id}` only to reconcile, e.g. after Greenlight was unavailable. `ReviewRequest.sequence` is the `sequence` of the last event applied to that review request (`0` before any event). Trilho applies the GET result only if its `sequence` is greater than the last one Trilho applied, and then stores that `sequence`, so a later webhook with a lower or equal `sequence` is ignored.

## Open questions for Greenlight

1. **First upload in the portal** (proposal): the create request carries no file and no email; the student uploads version 1 in the portal. Does Greenlight accept this?
2. **Portal account:** how is the student's portal identity created from `externalUserId` + `displayName`, given the access link replaces the login?
3. **After `changes_requested`:** does the new version restart at step 1 or continue at the step that asked for changes? (Affects `currentStep` in the next `new_version` event.) **Proposal:** the new version returns to the step that requested changes.
4. **Access links:** single-use or reusable until they expire? Can a link be opened for an `approved` review? **Proposal:** reusable until they expire; for an `approved` review the portal opens in read-only mode.
5. **Reviewers for the demo:** who reviews at each step (fictional accounts), and how many steps?
6. **Stack and hosting:** Greenlight's stack, hosting, and the URLs for test and demo environments.
7. **Webhook before the review is stored:** if Greenlight sends the first event before Trilho has saved the `POST /review-requests` response (e.g. Trilho's save failed after Greenlight created it), Trilho answers `404` and the event is not retried. **Proposal:** Trilho saves the review in the same request that creates it and reconciles with `GET /review-requests/{id}`; alternatively Greenlight could retry `404` for a few minutes. **Trilho side (decision 057):** if Trilho cannot store the review after Greenlight created it, Trilho cancels it in Greenlight (best effort), so no active orphan is left.
