import type { AssetStatus } from "@/types";
import type { ReviewRequest, ReviewStateInput, ReviewStatus } from "@/types/trilho";

const STATUS_MAP: Record<AssetStatus, ReviewStatus> = {
  draft: "awaiting_upload",
  in_review: "in_review",
  changes_requested: "changes_requested",
  approved: "approved",
  archived: "cancelled",
};

const STEP_NAMES: Record<string, string> = {
  peer: "Peer review",
  career_service: "Career Service review",
  mentor: "Mentor review",
};

export function toReviewStatus(status: AssetStatus): ReviewStatus {
  return STATUS_MAP[status];
}

export function stepName(reviewerType: string): string {
  const known = STEP_NAMES[reviewerType];
  if (known) return known;
  const words = reviewerType.split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return `${words.join(" ")} review`;
}

function currentStepFor(status: ReviewStatus, totalSteps: number, input: ReviewStateInput): number | null {
  if (status === "awaiting_upload") return null;
  if (status === "approved") return totalSteps;
  return input.instance?.current_step ?? null;
}

// Pure mapping from Greenlight's internal state to the contract's ReviewRequest.
export function toReviewRequest(input: ReviewStateInput): ReviewRequest {
  const status = toReviewStatus(input.assetStatus);
  const totalSteps = input.steps.length;
  const currentStep = currentStepFor(status, totalSteps, input);
  const step = input.steps.find((s) => s.step_order === currentStep);

  const versionNumbers = input.versions.map((v) => v.version_num);
  const latestVersion = versionNumbers.length > 0 ? Math.max(...versionNumbers) : null;
  const currentVersion = input.versions.find((v) => v.is_current)?.version_num ?? latestVersion;

  return {
    id: input.link.id,
    externalApplicationId: input.link.external_application_id,
    status,
    currentStep,
    totalSteps,
    currentStepName: step ? stepName(step.reviewer_type) : null,
    latestVersion,
    approvedVersion: status === "approved" ? currentVersion : null,
    createdAt: new Date(input.link.created_at).toISOString(),
    updatedAt: new Date(input.link.updated_at).toISOString(),
    sequence: input.link.sequence,
  };
}
