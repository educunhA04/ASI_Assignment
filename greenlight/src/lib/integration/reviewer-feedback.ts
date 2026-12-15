import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReviewerFeedbackItem, StepDecision } from "@/types";
import { reviewerTypeLabel } from "@/lib/accounts/roles";
import { TRILHO_PATH_SYSTEM_KEY } from "@/lib/approval-engine";

export type FeedbackDecisionRow = {
  id: string;
  step_order: number;
  decision: StepDecision;
  comment: string | null;
  decided_at: string;
};

type StepRow = { step_order: number; reviewer_type: string };

// Deliberately no reviewer_id and no join to users: Trilho students cannot read
// public.users, and the feedback is attributed to the step, not the person (D28).
const FEEDBACK_COLUMNS = "id, step_order, decision, comment, decided_at";

const DECISION_LABELS: Record<StepDecision, string> = {
  approved: "Approved",
  changes_requested: "Changes requested",
};

export function buildReviewerFeedback(decisions: FeedbackDecisionRow[], steps: StepRow[]): ReviewerFeedbackItem[] {
  const typeByStep = new Map(steps.map((s) => [s.step_order, s.reviewer_type]));
  return [...decisions]
    .sort((a, b) => b.decided_at.localeCompare(a.decided_at))
    .map((d) => {
      const reviewerType = typeByStep.get(d.step_order);
      const comment = d.comment?.trim() ? d.comment : null;
      return {
        id: d.id,
        stepName: reviewerType ? reviewerTypeLabel(reviewerType) : `Step ${d.step_order}`,
        decision: d.decision,
        decisionLabel: DECISION_LABELS[d.decision],
        comment,
        decidedAt: d.decided_at,
      };
    });
}

// Returns null for marketing assets, so the page renders no feedback section.
// Uses the caller's own client: RLS (0001 + 0008) decides what they may read.
export async function loadReviewerFeedback(
  supabase: SupabaseClient,
  opts: { instanceId: string | null; pathSystemKey: string | null | undefined; steps: StepRow[] }
): Promise<ReviewerFeedbackItem[] | null> {
  if (opts.pathSystemKey !== TRILHO_PATH_SYSTEM_KEY) return null;
  if (!opts.instanceId) return [];

  const { data, error } = await supabase
    .from("step_decisions")
    .select(FEEDBACK_COLUMNS)
    .eq("approval_instance_id", opts.instanceId)
    .order("decided_at", { ascending: false });

  if (error || !data) return [];
  return buildReviewerFeedback(data as FeedbackDecisionRow[], opts.steps);
}
