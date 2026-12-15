export type UserRole = "marketing_lead" | "reviewer" | "creator";
export type UserSource = "trilho";
export type ReviewerType = "brand" | "legal" | "exec" | "peer" | "career_service" | "mentor";
export type AssetStatus = "draft" | "in_review" | "changes_requested" | "approved" | "archived";
export type AssetChannel = "social" | "email" | "paid" | "web" | "in-store" | "other";
export type AuditAction =
  | "submitted"
  | "routed"
  | "approved_step"
  | "changes_requested"
  | "new_version"
  | "fully_approved"
  | "archived"
  | "trilho_review_requested"
  | "trilho_cancelled";
export type ApprovalInstanceStatus = "in_progress" | "approved" | "changes_requested" | "cancelled";
export type StepDecision = "approved" | "changes_requested";

export interface User {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  reviewer_type: ReviewerType | null;
  // Set only on accounts the Trilho integration created for a student.
  source?: UserSource | null;
  external_user_id?: string | null;
  created_at: string;
}

export interface Campaign {
  id: string;
  name: string;
  description: string | null;
  launch_date: string;
  status: "active" | "completed" | "archived";
  created_by: string;
  created_at: string;
}

export interface ApprovalPath {
  id: string;
  name: string;
  description: string | null;
  applies_when: string | null;
  created_by: string;
  created_at: string;
  steps?: ApprovalStep[];
}

export interface ApprovalStep {
  id: string;
  approval_path_id: string;
  step_order: number;
  reviewer_type: ReviewerType;
  assigned_to: string | null;
  sla_hours: number;
  created_at: string;
}

export interface Asset {
  id: string;
  campaign_id: string;
  name: string;
  channel: AssetChannel;
  has_price_claim: boolean;
  approval_path_id: string | null;
  status: AssetStatus;
  submitted_by: string;
  launch_date: string | null;
  created_at: string;
  campaign?: Campaign;
  current_version?: AssetVersion;
  approval_instance?: ApprovalInstance;
}

export interface AssetVersion {
  id: string;
  asset_id: string;
  version_num: number;
  file_url: string;
  file_name: string;
  file_type: string;
  is_current: boolean;
  uploaded_by: string;
  uploaded_at: string;
}

export interface ApprovalInstance {
  id: string;
  asset_id: string;
  approval_path_id: string;
  current_step: number;
  status: ApprovalInstanceStatus;
  started_at: string;
  completed_at: string | null;
  approval_path?: ApprovalPath;
}

export interface StepDecisionRecord {
  id: string;
  approval_instance_id: string;
  step_order: number;
  asset_version_id: string;
  reviewer_id: string;
  decision: StepDecision;
  comment: string | null;
  decided_at: string;
  reviewer?: User;
}

// A step decision as shown on a Trilho asset: the step, never the person.
export interface ReviewerFeedbackItem {
  id: string;
  stepName: string;
  decision: StepDecision;
  decisionLabel: string;
  comment: string | null;
  decidedAt: string;
}

export interface Comment {
  id: string;
  asset_version_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author?: User;
}

export interface AuditEvent {
  id: string;
  asset_id: string | null;
  asset_version_id: string | null;
  actor_id: string;
  action: AuditAction;
  metadata: Record<string, unknown> | null;
  created_at: string;
  actor?: User;
  asset?: Asset;
}
