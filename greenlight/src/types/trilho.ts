import type { AssetStatus, ApprovalInstanceStatus } from "./index";

export type ClientSystem = "trilho";

export type DocumentType = "cv" | "cover_letter" | "portfolio";

export type ReviewStatus = "awaiting_upload" | "in_review" | "changes_requested" | "approved" | "cancelled";

export interface ReviewRequest {
  id: string;
  externalApplicationId: string;
  status: ReviewStatus;
  currentStep: number | null;
  totalSteps: number;
  currentStepName: string | null;
  latestVersion: number | null;
  approvedVersion: number | null;
  createdAt: string;
  updatedAt: string;
  sequence: number;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
}

export interface TrilhoReviewRequestRow {
  id: string;
  asset_id: string;
  client_system: string;
  external_application_id: string;
  external_user_id: string;
  display_name: string;
  document_type: DocumentType;
  job_company: string;
  job_role: string;
  job_type: string;
  job_deadline: string | null;
  sequence: number;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewStateInput {
  link: Pick<TrilhoReviewRequestRow, "id" | "external_application_id" | "sequence" | "created_at" | "updated_at">;
  assetStatus: AssetStatus;
  steps: { step_order: number; reviewer_type: string }[];
  instance: { current_step: number; status: ApprovalInstanceStatus } | null;
  versions: { version_num: number; is_current: boolean }[];
}

// Contract: AccessLink (POST /review-requests/{id}/access-links).
export interface AccessLink {
  url: string;
  expiresAt: string;
}

// Contract: WebhookEventType / WebhookEventData / WebhookEvent.
export type WebhookEventType = "step_changed" | "changes_requested" | "new_version" | "approved" | "cancelled";

export interface WebhookEventData {
  status: ReviewStatus;
  currentStep: number | null;
  currentStepName: string | null;
  totalSteps: number;
  version: number | null;
}

export interface WebhookEvent {
  eventId: string;
  type: WebhookEventType;
  sequence: number;
  occurredAt: string;
  reviewRequestId: string;
  externalApplicationId: string;
  data: WebhookEventData;
}

// What trilho_append_event() returns: the state of the review request right
// after the event, read in the same transaction that took the sequence number.
export interface TrilhoEventSnapshot {
  event_id: string;
  type: WebhookEventType;
  sequence: number;
  occurred_at: string;
  link: ReviewStateInput["link"];
  asset_status: AssetStatus;
  steps: ReviewStateInput["steps"];
  versions: ReviewStateInput["versions"];
  instance: ReviewStateInput["instance"];
}

// What a valid access link resolves to: enough to sign the student in and open the asset.
export interface ResolvedAccessLink {
  reviewRequestId: string;
  assetId: string;
  clientSystem: ClientSystem;
  externalUserId: string;
  displayName: string;
}
