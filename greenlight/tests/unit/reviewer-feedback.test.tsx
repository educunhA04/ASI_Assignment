import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildReviewerFeedback,
  loadReviewerFeedback,
  type FeedbackDecisionRow,
} from "@/lib/integration/reviewer-feedback";
import { TRILHO_PATH_SYSTEM_KEY } from "@/lib/approval-engine";
import ReviewerFeedback from "@/app/(app)/assets/[id]/reviewer-feedback";
import { createSupabaseMock, findCall, filterValue } from "./supabase-mock";

const INSTANCE_ID = "11111111-0000-0000-0000-000000000001";

const STEPS = [
  { step_order: 1, reviewer_type: "peer" },
  { step_order: 2, reviewer_type: "career_service" },
  { step_order: 3, reviewer_type: "mentor" },
];

const DECISIONS: FeedbackDecisionRow[] = [
  {
    id: "d1",
    step_order: 1,
    decision: "approved",
    comment: null,
    decided_at: "2026-12-10T09:00:00.000Z",
  },
  {
    id: "d2",
    step_order: 2,
    decision: "changes_requested",
    comment: "Quantify the results in your last role.",
    decided_at: "2026-12-12T14:30:00.000Z",
  },
  {
    id: "d3",
    step_order: 1,
    decision: "approved",
    comment: "Clear structure.",
    decided_at: "2026-12-11T10:00:00.000Z",
  },
];

describe("buildReviewerFeedback", () => {
  it("labels steps and decisions, newest first", () => {
    const items = buildReviewerFeedback(DECISIONS, STEPS);
    expect(items.map((i) => i.id)).toEqual(["d2", "d3", "d1"]);
    expect(items[0]).toEqual({
      id: "d2",
      stepName: "Career Service",
      decision: "changes_requested",
      decisionLabel: "Changes requested",
      comment: "Quantify the results in your last role.",
      decidedAt: "2026-12-12T14:30:00.000Z",
    });
    expect(items[1]).toMatchObject({ stepName: "Peer", decisionLabel: "Approved", comment: "Clear structure." });
    expect(items[2].comment).toBeNull();
  });

  it("treats a blank comment as no comment", () => {
    const [item] = buildReviewerFeedback([{ ...DECISIONS[0], comment: "   " }], STEPS);
    expect(item.comment).toBeNull();
  });

  it("labels the Mentor step and falls back to the step number for an unknown step", () => {
    const items = buildReviewerFeedback(
      [
        { ...DECISIONS[0], id: "m", step_order: 3, decided_at: "2026-12-14T00:00:00.000Z" },
        { ...DECISIONS[0], id: "x", step_order: 9 },
      ],
      STEPS
    );
    expect(items[0].stepName).toBe("Mentor");
    expect(items[1].stepName).toBe("Step 9");
  });
});

describe("loadReviewerFeedback", () => {
  it("returns null for a marketing asset and queries nothing", async () => {
    const { client, calls } = createSupabaseMock();
    const result = await loadReviewerFeedback(client, {
      instanceId: INSTANCE_ID,
      pathSystemKey: null,
      steps: STEPS,
    });
    expect(result).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("reads the current instance's decisions without any user columns", async () => {
    const { client, calls } = createSupabaseMock((call) =>
      call.table === "step_decisions" ? { data: DECISIONS, error: null } : undefined
    );
    const result = await loadReviewerFeedback(client, {
      instanceId: INSTANCE_ID,
      pathSystemKey: TRILHO_PATH_SYSTEM_KEY,
      steps: STEPS,
    });

    expect(result?.map((i) => i.stepName)).toEqual(["Career Service", "Peer", "Peer"]);
    expect(calls.map((c) => c.table)).toEqual(["step_decisions"]);

    const call = findCall(calls, "step_decisions", "select");
    expect(filterValue(call, "approval_instance_id")).toBe(INSTANCE_ID);
    expect(call?.columns).toBeTruthy();
    expect(call?.columns).not.toMatch(/users|reviewer|full_name|email|\*/);
  });

  it("returns an empty list for a Trilho asset with no instance yet", async () => {
    const { client, calls } = createSupabaseMock();
    const result = await loadReviewerFeedback(client, {
      instanceId: null,
      pathSystemKey: TRILHO_PATH_SYSTEM_KEY,
      steps: STEPS,
    });
    expect(result).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("returns an empty list when the query fails", async () => {
    const { client } = createSupabaseMock(() => ({ data: null, error: { message: "boom" } }));
    const result = await loadReviewerFeedback(client, {
      instanceId: INSTANCE_ID,
      pathSystemKey: TRILHO_PATH_SYSTEM_KEY,
      steps: STEPS,
    });
    expect(result).toEqual([]);
  });
});

describe("<ReviewerFeedback />", () => {
  it("lists decisions with step names, decisions and comments", () => {
    const html = renderToStaticMarkup(<ReviewerFeedback items={buildReviewerFeedback(DECISIONS, STEPS)} />);
    expect(html).toContain("Feedback from reviewers");
    expect(html).toContain("Career Service");
    expect(html).toContain("Changes requested");
    expect(html).toContain("Quantify the results in your last role.");
    expect(html).toContain("Peer");
    expect(html).toContain("Approved");
    expect(html.indexOf("Career Service")).toBeLessThan(html.indexOf("Clear structure."));
  });

  it("shows an empty state for a Trilho asset with no decisions yet", () => {
    const html = renderToStaticMarkup(<ReviewerFeedback items={[]} />);
    expect(html).toContain("Feedback from reviewers");
    expect(html).toContain("No feedback from reviewers yet.");
  });

  it("renders nothing for a marketing asset", () => {
    expect(renderToStaticMarkup(<ReviewerFeedback items={null} />)).toBe("");
  });
});
