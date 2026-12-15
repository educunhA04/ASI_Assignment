import { describe, it, expect } from "vitest";
import { stepName, toReviewRequest, toReviewStatus } from "@/lib/integration/review-request-state";
import type { ReviewStateInput } from "@/types/trilho";

const steps = [
  { step_order: 2, reviewer_type: "career_service" },
  { step_order: 1, reviewer_type: "peer" },
  { step_order: 3, reviewer_type: "mentor" },
];

function input(overrides: Partial<ReviewStateInput> = {}): ReviewStateInput {
  return {
    link: {
      id: "11111111-2222-4333-8444-555555555555",
      external_application_id: "3f6c2a1e-8b4d-4c3a-9e2f-1a7b5d9c0e41",
      sequence: 0,
      created_at: "2026-12-14T10:00:00+00:00",
      updated_at: "2026-12-14T10:00:00+00:00",
    },
    assetStatus: "draft",
    steps,
    instance: null,
    versions: [],
    ...overrides,
  };
}

describe("toReviewStatus", () => {
  it("maps every internal asset status to the contract", () => {
    expect(toReviewStatus("draft")).toBe("awaiting_upload");
    expect(toReviewStatus("in_review")).toBe("in_review");
    expect(toReviewStatus("changes_requested")).toBe("changes_requested");
    expect(toReviewStatus("approved")).toBe("approved");
    expect(toReviewStatus("archived")).toBe("cancelled");
  });
});

describe("stepName", () => {
  it("names the Trilho steps as in the contract", () => {
    expect(stepName("peer")).toBe("Peer review");
    expect(stepName("career_service")).toBe("Career Service review");
    expect(stepName("mentor")).toBe("Mentor review");
  });

  it("falls back to a title-cased reviewer type", () => {
    expect(stepName("brand")).toBe("Brand review");
  });
});

describe("toReviewRequest", () => {
  it("returns the contract's freshly created shape", () => {
    expect(toReviewRequest(input())).toEqual({
      id: "11111111-2222-4333-8444-555555555555",
      externalApplicationId: "3f6c2a1e-8b4d-4c3a-9e2f-1a7b5d9c0e41",
      status: "awaiting_upload",
      currentStep: null,
      totalSteps: 3,
      currentStepName: null,
      latestVersion: null,
      approvedVersion: null,
      createdAt: "2026-12-14T10:00:00.000Z",
      updatedAt: "2026-12-14T10:00:00.000Z",
      sequence: 0,
    });
  });

  it("reports the current step while in review", () => {
    const res = toReviewRequest(
      input({
        assetStatus: "in_review",
        instance: { current_step: 2, status: "in_progress" },
        versions: [{ version_num: 1, is_current: true }],
        link: { ...input().link, sequence: 2 },
      })
    );
    expect(res).toMatchObject({
      status: "in_review",
      currentStep: 2,
      currentStepName: "Career Service review",
      latestVersion: 1,
      approvedVersion: null,
      sequence: 2,
    });
  });

  it("keeps the step that asked for changes", () => {
    const res = toReviewRequest(
      input({
        assetStatus: "changes_requested",
        instance: { current_step: 2, status: "changes_requested" },
        versions: [{ version_num: 1, is_current: true }],
      })
    );
    expect(res).toMatchObject({ status: "changes_requested", currentStep: 2, currentStepName: "Career Service review" });
  });

  it("sets the approved version and the last step when approved", () => {
    const res = toReviewRequest(
      input({
        assetStatus: "approved",
        instance: { current_step: 3, status: "approved" },
        versions: [
          { version_num: 1, is_current: false },
          { version_num: 2, is_current: true },
        ],
      })
    );
    expect(res).toMatchObject({
      status: "approved",
      currentStep: 3,
      currentStepName: "Mentor review",
      latestVersion: 2,
      approvedVersion: 2,
    });
  });

  it("maps archived to cancelled, with no step when nothing was uploaded", () => {
    expect(toReviewRequest(input({ assetStatus: "archived" }))).toMatchObject({
      status: "cancelled",
      currentStep: null,
      currentStepName: null,
      approvedVersion: null,
    });
  });

  it("keeps the step reached when cancelled during review", () => {
    const res = toReviewRequest(
      input({
        assetStatus: "archived",
        instance: { current_step: 1, status: "in_progress" },
        versions: [{ version_num: 1, is_current: true }],
      })
    );
    expect(res).toMatchObject({ status: "cancelled", currentStep: 1, currentStepName: "Peer review", latestVersion: 1 });
  });

  it("never reports a step while awaiting the first upload", () => {
    const res = toReviewRequest(input({ instance: { current_step: 1, status: "in_progress" } }));
    expect(res.currentStep).toBeNull();
    expect(res.currentStepName).toBeNull();
  });
});
