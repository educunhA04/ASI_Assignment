export type AppRole = "marketing_lead" | "reviewer" | "creator" | "unassigned";
export type ReviewerType = "brand" | "legal" | "exec";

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
    return `Reviewer · ${reviewerType.charAt(0).toUpperCase() + reviewerType.slice(1)}`;
  }

  return ROLE_LABELS[role];
}

export function buildInviteUrl(origin: string, token: string): string {
  return `${origin}/join/${token}`;
}
