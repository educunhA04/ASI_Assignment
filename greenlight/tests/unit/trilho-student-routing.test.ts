import { describe, it, expect } from "vitest";
import { routeAssetOnOwnPath, studentUploadMode } from "@/lib/approval-engine";
import { createSupabaseMock, filterValue, findCall } from "./supabase-mock";

const ASSET_ID = "a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a";
const TRILHO_PATH = "bbbbbbbb-7777-0000-0000-000000000001";
const STUDENT_ID = "c0ffee00-0000-4000-8000-000000000001";

describe("routeAssetOnOwnPath", () => {
  it("starts the review on the asset's own Trilho path, never by automatic selection", async () => {
    const { client, calls } = createSupabaseMock((call) => {
      if (call.table === "assets" && call.op === "select") return { data: { approval_path_id: TRILHO_PATH }, error: null };
      if (call.table === "approval_paths") {
        return {
          data: {
            id: TRILHO_PATH,
            name: "Trilho — document review",
            steps: [{ step_order: 3 }, { step_order: 1 }, { step_order: 2 }],
          },
          error: null,
        };
      }
      if (call.table === "approval_instances") return { data: { id: "inst-1" }, error: null };
      return { data: null, error: null };
    });

    const result = await routeAssetOnOwnPath(client, ASSET_ID, STUDENT_ID);
    expect(result).toEqual({ success: true, instance: { id: "inst-1" } });

    const pathQueries = calls.filter((c) => c.table === "approval_paths");
    expect(pathQueries).toHaveLength(1);
    expect(filterValue(pathQueries[0], "id")).toBe(TRILHO_PATH);

    expect(findCall(calls, "assets", "update")?.payload).toEqual({ approval_path_id: TRILHO_PATH, status: "in_review" });
    expect(findCall(calls, "approval_instances", "insert")?.payload).toEqual({
      asset_id: ASSET_ID,
      approval_path_id: TRILHO_PATH,
      current_step: 1,
      status: "in_progress",
    });
    expect(findCall(calls, "audit_events", "insert")?.payload).toEqual({
      asset_id: ASSET_ID,
      actor_id: STUDENT_ID,
      action: "routed",
      metadata: { path_name: "Trilho — document review", step_count: 3 },
    });
  });

  it("refuses an asset without a path instead of picking one", async () => {
    const { client, calls } = createSupabaseMock((call) =>
      call.table === "assets" ? { data: { approval_path_id: null }, error: null } : { data: null, error: null }
    );
    expect(await routeAssetOnOwnPath(client, ASSET_ID, STUDENT_ID)).toEqual({ error: "This asset has no approval path" });
    expect(calls.some((c) => c.table === "approval_paths" || c.table === "approval_instances")).toBe(false);
  });
});

describe("studentUploadMode", () => {
  it("allows version 1 only while the review awaits its document", () => {
    expect(studentUploadMode("draft", 0)).toBe("first");
    expect(studentUploadMode("draft", 1)).toBe("read_only");
  });

  it("allows a new version only after changes were requested", () => {
    expect(studentUploadMode("changes_requested", 1)).toBe("next");
    expect(studentUploadMode("in_review", 1)).toBe("read_only");
  });

  it("is read-only once approved or cancelled", () => {
    expect(studentUploadMode("approved", 2)).toBe("read_only");
    expect(studentUploadMode("archived", 1)).toBe("read_only");
  });
});
