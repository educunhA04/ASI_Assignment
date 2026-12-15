# Assignment 3 — Phase 3.4 (Greenlight): reviewer feedback on Trilho assets

Context: read CLAUDE.md (Trilho integration), `docs/integration/decisions.md` (D1–D27), migration `0008_trilho_student_access.sql` (restrictive student policies), `src/app/(app)/assets/[id]/page.tsx` and `src/lib/accounts/roles.ts`. Branch: `feature/trilho-integration`. Baseline: 168 tests passing, 8 pre-existing lint errors.

Bug found in the local end-to-end test: when a reviewer clicks "Request changes" on a Trilho asset, the text they type is stored in `step_decisions.comment`, not in the `comments` table. The asset page only lists the `comments` table, so the Trilho student never sees why changes were requested.

## Requirements
Fix, ONLY for Trilho assets (assets linked in `trilho_review_requests`; marketing assets stay exactly as today):
1. On the asset page, add a "Feedback from reviewers" section above the comments list, showing the step decisions of the current approval instance, newest first: step name (use `reviewerTypeLabel`: "Peer", "Career Service", "Mentor"), decision ("Approved" / "Changes requested"), the comment when present, and the date.
2. Show the step name as the author, never a person's name (students cannot read `public.users`).
3. Visible to the Trilho student and to reviewers/lead on that asset. RLS from 0008 already allows students to read `step_decisions` of their own instance — verify that, and do not add a migration unless strictly needed (tell me first).
4. Save this as `docs/prompts/04-trilho-feedback-section.md`, add a decision to `docs/integration/decisions.md`.
5. Tests first: the section lists decisions with labels and comments; it is not rendered for marketing assets; no user names are queried.
6. Run `npm test`, `npm run lint` (no new errors), `npm run build`. Do not commit. Report files changed and tests before/after.
