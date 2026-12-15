export type AppRole = "marketing_lead" | "reviewer" | "creator" | "unassigned";
export type { ReviewerType } from "@/types";
import type { ReviewerType } from "@/types";

export const REVIEWER_TYPES: ReviewerType[] = ["brand", "legal", "exec", "peer", "career_service", "mentor"];

export const REVIEWER_TYPE_LABELS: Record<ReviewerType, string> = {
  brand: "Brand",
  legal: "Legal",
  exec: "Exec",
  peer: "Peer",
  career_service: "Career Service",
  mentor: "Mentor",
};

// Accepts any string because step rows come from the database untyped.
export function reviewerTypeLabel(reviewerType: string): string {
  const known = REVIEWER_TYPE_LABELS[reviewerType as ReviewerType];
  if (known) return known;
  return reviewerType
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export const ROLE_LABELS: Record<AppRole, string> = {
  marketing_lead: "Admin (Marketing lead)",
  reviewer: "Reviewer",
  creator: "Creator",
  unassigned: "Unassigned",
};

export const ASSIGNABLE_ROLES: AppRole[] = ["marketing_lead", "reviewer", "creator"];

export function isAdmin(role: AppRole | null | undefined): boolean {
  return role === "marketing_lead";
}

export function needsReviewerType(role: AppRole | null | undefined): boolean {
  return role === "reviewer";
}

export function describeInvite(role: AppRole | null, reviewerType: ReviewerType | null): string {
  if (role === null) {
    return "Role assigned later by an admin";
  }

  if (role === "reviewer" && reviewerType !== null) {
    return `Reviewer · ${REVIEWER_TYPE_LABELS[reviewerType] ?? reviewerType}`;
  }

  return ROLE_LABELS[role];
}

export function buildInviteUrl(origin: string, token: string): string {
  return `${origin}/join/${token}`;
}
