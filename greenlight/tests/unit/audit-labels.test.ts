import { describe, it, expect } from "vitest";
import { ACTION_LABELS, auditActionLabel } from "@/lib/audit/action-labels";

describe("audit action labels", () => {
  it("shows the Trilho actions with readable labels", () => {
    expect(ACTION_LABELS.trilho_review_requested.label).toBe("Review requested (Trilho)");
    expect(ACTION_LABELS.trilho_cancelled.label).toBe("Cancelled by Trilho");
  });

  it("keeps the existing labels", () => {
    expect(auditActionLabel("approved_step").label).toBe("Approved step");
    expect(auditActionLabel("fully_approved").label).toBe("Fully approved");
  });

  it("never shows a raw snake_case action, even for an unknown one", () => {
    for (const { label } of Object.values(ACTION_LABELS)) expect(label).not.toMatch(/_/);
    expect(auditActionLabel("some_future_action").label).toBe("Some future action");
  });
});
