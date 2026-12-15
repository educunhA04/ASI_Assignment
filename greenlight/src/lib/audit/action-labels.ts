import type { AuditAction } from "@/types";

export interface ActionLabel {
  label: string;
  color: string;
}

export const ACTION_LABELS: Record<AuditAction, ActionLabel> = {
  submitted:               { label: "Submitted",                 color: "text-blue-600 bg-blue-50" },
  routed:                  { label: "Routed",                    color: "text-purple-600 bg-purple-50" },
  approved_step:           { label: "Approved step",             color: "text-green-600 bg-green-50" },
  changes_requested:       { label: "Changes requested",         color: "text-[var(--accent)] bg-red-50" },
  new_version:             { label: "New version",               color: "text-orange-600 bg-orange-50" },
  fully_approved:          { label: "Fully approved",            color: "text-green-700 bg-green-100" },
  archived:                { label: "Archived",                  color: "text-muted-c bg-surface-2" },
  trilho_review_requested: { label: "Review requested (Trilho)", color: "text-sky-700 bg-sky-50" },
  trilho_cancelled:        { label: "Cancelled by Trilho",       color: "text-muted-c bg-surface-2" },
};

export function auditActionLabel(action: string): ActionLabel {
  const known = ACTION_LABELS[action as AuditAction];
  if (known) return known;
  const text = action.replace(/_/g, " ");
  return { label: text.charAt(0).toUpperCase() + text.slice(1), color: "text-muted-c bg-surface-2" };
}
