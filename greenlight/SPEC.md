# Greenlight — SPEC.md

Approval hub for retail marketing teams. Every campaign asset gets one living version and a clear path to "cleared to ship."

## Tech Stack

- **Framework**: Next.js 15 (App Router, TypeScript)
- **Styling**: Tailwind CSS
- **Database**: Supabase (PostgreSQL)
- **Auth**: Supabase Auth
- **Storage**: Supabase Storage (asset file uploads)
- **Hosting**: Vercel
- **Tests**: Vitest (unit), Playwright (e2e)

## Folder Structure

```
greenlight/
├── src/
│   ├── app/
│   │   ├── (auth)/login/        # Login page
│   │   └── (app)/               # Authenticated routes
│   │       ├── dashboard/       # "What needs me" dashboard
│   │       ├── campaigns/       # Campaign list + detail
│   │       ├── assets/          # Asset review + versioning
│   │       ├── approval-paths/  # Template management
│   │       └── audit-trail/     # Immutable event log
│   ├── components/
│   │   ├── ui/                  # Primitive components (Button, Badge, etc.)
│   │   ├── dashboard/           # Dashboard-specific components
│   │   ├── campaigns/           # Campaign list/card components
│   │   ├── assets/              # Asset viewer, version selector, comment pins
│   │   └── approval/            # Approval stepper, decision buttons
│   ├── lib/
│   │   ├── supabase/            # Client + server Supabase instances
│   │   └── approval-engine/     # State machine: route, advance, block
│   └── types/                   # Shared TypeScript types
├── supabase/migrations/         # SQL migrations
├── tests/
│   ├── unit/                    # Vitest — approval engine logic
│   └── e2e/                     # Playwright — critical user flows
├── SPEC.md
└── CLAUDE.md
```

## Roles

| Role | Description |
|---|---|
| `marketing_lead` | Owns campaigns, sees full dashboard, unblocks — does NOT approve |
| `reviewer` | Brand / Legal / Exec — sees only their queue, approves or requests changes |
| `creator` | Submits assets, responds to change requests, uploads new versions |

## User Stories — MUST (MVP scope)

### US-1 — Submit & auto-route
As a **creator**, I can submit an asset under a campaign and channel so it enters the correct approval path automatically.

**Accept:** On submit, a template is assigned from channel + price-claim detection; the asset appears in the first reviewer's queue with a launch date.

### US-2 — Reviewer queue
As a **reviewer**, I can see every asset awaiting my decision in one queue, ordered by deadline risk.

**Accept:** "Awaiting my review" lists only assets where I am the active step; at-risk items are flagged red.

### US-3 — Approve / Request changes
As a **reviewer**, I can Approve or Request changes, with a comment.

**Accept:** Approve advances the stepper to the next step (or "Cleared to ship"); Request changes returns to the creator and requires a comment. Both actions write an audit event.

### US-4 — Version history
As **any user**, I always know which version is current and can view history.

**Accept:** Only the latest version is actionable; opening an older version shows a "Superseded" banner; each version keeps its own comments.

### US-5 — Lead dashboard
As the **marketing lead**, I can see what is blocked and at risk across all campaigns on one dashboard.

**Accept:** Metric cards for Awaiting / At risk / Approved today / Blocked, each filtering a deadline-sorted asset list.

### US-6 — Audit trail
As a **compliance officer**, every approval action is captured in an immutable audit trail.

**Accept:** Each event records actor, role, action, version and timestamp; entries cannot be edited or deleted (enforced by RLS).

## Out of Scope (MVP)

- In-app creative editing
- Publishing / scheduling to channels
- SLA notifications / email alerts
- External studio portal
- Calendar / timeline view
- Campaign budgeting

## Data Tables

See `supabase/migrations/0001_init.sql`.
