import { describe, it, expect } from "vitest";
import { detectPriceClaim, routeAsset, advanceApproval, newVersionInstanceUpdate } from "@/lib/approval-engine";
import { createSupabaseMock, findCall, type QueryCall } from "./supabase-mock";

describe("detectPriceClaim", () => {
  it("flags copy that contains a price-claim keyword", () => {
    expect(detectPriceClaim("20% off everything")).toBe(true);
    expect(detectPriceClaim("Save $5 this weekend")).toBe(true);
    expect(detectPriceClaim("Best deal of the season")).toBe(true);
    expect(detectPriceClaim("Free shipping on all orders")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(detectPriceClaim("BIG SALE NOW")).toBe(true);
  });

  it("returns false for copy with no price language", () => {
    expect(detectPriceClaim("New winter lookbook")).toBe(false);
    expect(detectPriceClaim("Brand story video")).toBe(false);
  });
});

describe("routeAsset", () => {
  const pricePath = {
    id: "path-price",
    name: "Price claim path",
    applies_when: "price claims and % discounts",
    steps: [
      { id: "s2", step_order: 2, reviewer_type: "legal" },
      { id: "s1", step_order: 1, reviewer_type: "brand" },
    ],
  };
  const standardPath = {
    id: "path-standard",
    name: "Standard path",
    applies_when: "everything else",
    steps: [{ id: "s3", step_order: 1, reviewer_type: "brand" }],
  };

  function mockWithPaths(paths: unknown[]) {
    return createSupabaseMock((call: QueryCall) => {
      if (call.table === "approval_paths") return { data: paths };
      if (call.table === "approval_instances" && call.op === "insert") {
        return { data: { id: "instance-1" }, error: null };
      }
      return { data: null, error: null };
    });
  }

  it("errors when no approval paths exist", async () => {
    const { client } = mockWithPaths([]);
    const res = await routeAsset(client, "asset-1", "Promo", "social", true, "user-1");
    expect(res).toEqual({ error: "No approval paths configured" });
  });

  it("errors when the selected path has no steps", async () => {
    const { client } = mockWithPaths([{ id: "p", name: "Empty", applies_when: null, steps: [] }]);
    const res = await routeAsset(client, "asset-1", "Promo", "social", false, "user-1");
    expect(res).toEqual({ error: "Selected approval path has no steps" });
  });

  it("routes a price-claim asset through the price path", async () => {
    const { client, calls } = mockWithPaths([standardPath, pricePath]);
    const res = await routeAsset(client, "asset-1", "20% off", "email", true, "user-1");

    expect(res).toMatchObject({ success: true, instance: { id: "instance-1" } });

    const update = findCall(calls, "assets", "update");
    expect(update?.payload).toMatchObject({ approval_path_id: "path-price", status: "in_review" });

    const audit = findCall(calls, "audit_events", "insert");
    expect(audit?.payload).toMatchObject({
      action: "routed",
      metadata: { path_name: "Price claim path", step_count: 2 },
    });
  });

  it("falls back to the first path when there is no price claim", async () => {
    const { client, calls } = mockWithPaths([standardPath, pricePath]);
    await routeAsset(client, "asset-1", "Lookbook", "web", false, "user-1");

    const update = findCall(calls, "assets", "update");
    expect(update?.payload).toMatchObject({ approval_path_id: "path-standard" });
  });

  it("ignores integration-owned paths (system_key) when routing marketing assets", async () => {
    const trilhoPath = {
      id: "path-trilho",
      name: "Trilho — document review",
      applies_when: "price off",
      system_key: "trilho_document_review",
      steps: [{ id: "s9", step_order: 1, reviewer_type: "peer" }],
    };
    const { client, calls } = mockWithPaths([trilhoPath, standardPath, pricePath]);
    await routeAsset(client, "asset-1", "Lookbook", "web", false, "user-1");
    expect(findCall(calls, "assets", "update")?.payload).toMatchObject({ approval_path_id: "path-standard" });

    const priced = mockWithPaths([trilhoPath, standardPath, pricePath]);
    await routeAsset(priced.client, "asset-2", "20% off", "email", true, "user-1");
    expect(findCall(priced.calls, "assets", "update")?.payload).toMatchObject({ approval_path_id: "path-price" });
  });

  it("errors when only integration-owned paths exist", async () => {
    const { client } = mockWithPaths([{ id: "p", name: "T", applies_when: null, system_key: "x", steps: [] }]);
    const res = await routeAsset(client, "asset-1", "Promo", "social", false, "user-1");
    expect(res).toEqual({ error: "No approval paths configured" });
  });
});

describe("advanceApproval", () => {
  function mockForDecision(steps: { step_order: number }[]) {
    return createSupabaseMock((call: QueryCall) => {
      if (call.table === "approval_instances" && call.op === "select") {
        return { data: { approval_path_id: "path-1" } };
      }
      if (call.table === "approval_steps" && call.op === "select") {
        return { data: steps };
      }
      return { data: null, error: null };
    });
  }

  it("returns the asset to the submitter on changes_requested", async () => {
    const { client, calls } = mockForDecision([{ step_order: 1 }, { step_order: 2 }]);
    const res = await advanceApproval(
      client, "asset-1", "instance-1", 1, "version-1", "reviewer-1", "changes_requested", "Fix the logo"
    );

    expect(res).toEqual({ status: "changes_requested" });

    const assetUpdate = findCall(calls, "assets", "update");
    expect(assetUpdate?.payload).toMatchObject({ status: "changes_requested" });

    const decision = findCall(calls, "step_decisions", "insert");
    expect(decision?.payload).toMatchObject({ decision: "changes_requested", comment: "Fix the logo" });
  });

  it("advances to the next step when more steps remain", async () => {
    const { client } = mockForDecision([{ step_order: 1 }, { step_order: 2 }]);
    const res = await advanceApproval(
      client, "asset-1", "instance-1", 1, "version-1", "reviewer-1", "approved", null
    );

    expect(res).toEqual({ status: "advanced", nextStep: 2 });
  });

  it("marks the asset fully approved on the final step", async () => {
    const { client, calls } = mockForDecision([{ step_order: 1 }, { step_order: 2 }]);
    const res = await advanceApproval(
      client, "asset-1", "instance-1", 2, "version-1", "reviewer-1", "approved", null
    );

    expect(res).toEqual({ status: "fully_approved" });

    const assetUpdate = findCall(calls, "assets", "update");
    expect(assetUpdate?.payload).toMatchObject({ status: "approved" });

    const audit = calls.filter((c) => c.table === "audit_events" && c.op === "insert");
    expect(audit.some((c) => (c.payload as { action: string }).action === "fully_approved")).toBe(true);
  });
});

describe("newVersionInstanceUpdate", () => {
  it("Trilho reviews resume at the step that requested changes (current_step untouched)", () => {
    expect(newVersionInstanceUpdate("trilho_document_review")).toEqual({ status: "in_progress" });
  });

  it("marketing paths keep restarting at step 1", () => {
    expect(newVersionInstanceUpdate(null)).toEqual({ status: "in_progress", current_step: 1 });
    expect(newVersionInstanceUpdate(undefined)).toEqual({ status: "in_progress", current_step: 1 });
    expect(newVersionInstanceUpdate("some_other_system_path")).toEqual({ status: "in_progress", current_step: 1 });
  });
});
