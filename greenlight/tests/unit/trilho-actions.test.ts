import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseMock, findCall, type QueryCall } from "./supabase-mock";
import type { TrilhoEventSnapshot, WebhookEvent, WebhookEventType } from "@/types/trilho";

const state = vi.hoisted(() => ({
  client: null as unknown,
  scheduled: [] as (() => Promise<void>)[],
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => state.client as SupabaseClient }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => { state.scheduled.push(task); } }));

import {
  approveStepAction,
  requestChangesAction,
  uploadDocumentAction,
  uploadNewVersionAction,
} from "@/app/(app)/assets/[id]/actions";

const ASSET_ID = "a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a";
const INSTANCE_ID = "1e2d3c4b-5a69-4788-9a0b-1c2d3e4f5a6b";
const VERSION_ID = "2f3e4d5c-6b7a-4899-8a1b-2c3d4e5f6a7b";
const PATH_ID = "bbbbbbbb-7777-0000-0000-000000000001";
const USER_ID = "c0ffee00-0000-4000-8000-000000000001";
const RR_ID = "0b8f7c2e-5a41-4d3b-9e6f-2c1a7d8e9f00";
const URL_ = "https://trilho.example.com/api/v1/webhooks/greenlight";

const STEPS = [
  { step_order: 1, reviewer_type: "peer" },
  { step_order: 2, reviewer_type: "career_service" },
  { step_order: 3, reviewer_type: "mentor" },
];

interface Scenario {
  profile: Record<string, unknown>;
  currentStep?: number;
  reviewerType?: string;
  assetStatus?: string;
  pathSystemKey?: string | null;
  trilho: boolean;
}

function snapshotFor(type: WebhookEventType, scenario: Scenario, currentStep: number): TrilhoEventSnapshot {
  const assetStatus =
    type === "approved" ? "approved" : type === "changes_requested" ? "changes_requested" : "in_review";
  return {
    event_id: `evt-${type}`,
    type,
    sequence: 7,
    occurred_at: "2026-12-15T09:10:00Z",
    link: { id: RR_ID, external_application_id: "app-fict-0001", sequence: 7, created_at: "2026-12-14T10:00:00Z", updated_at: "2026-12-15T09:10:00Z" },
    asset_status: assetStatus,
    steps: STEPS,
    versions: [{ version_num: 1, is_current: true }],
    instance: { current_step: currentStep, status: type === "approved" ? "approved" : "in_progress" },
  };
}

function setup(scenario: Scenario) {
  const currentStep = scenario.currentStep ?? 1;
  const mock = createSupabaseMock((call: QueryCall) => {
    if (call.op === "rpc" && call.table === "record_trilho_event") {
      if (!scenario.trilho) return { data: null, error: null };
      const { p_type } = call.payload as { p_type: WebhookEventType };
      const nextStep = p_type === "step_changed" ? currentStep + 1 : currentStep;
      return { data: snapshotFor(p_type, scenario, nextStep), error: null };
    }
    switch (call.table) {
      case "users":
        return { data: scenario.profile, error: null };
      case "approval_instances":
        if (call.op === "select") {
          return { data: { current_step: currentStep, status: "in_progress", approval_path_id: PATH_ID }, error: null };
        }
        return { data: null, error: null };
      case "approval_steps":
        return { data: STEPS, error: null };
      case "assets":
        if (call.op === "select" && call.single) {
          return {
            data: { status: scenario.assetStatus ?? "in_review", approval_path: { system_key: scenario.pathSystemKey ?? null } },
            error: null,
          };
        }
        return { data: null, error: null };
      case "asset_versions":
        if (call.op === "insert") return { data: { id: VERSION_ID }, error: null };
        if (call.op === "select") {
          const result = { data: [{ version_num: 1 }], error: null, count: 1 };
          return result;
        }
        return { data: null, error: null };
      default:
        return { data: null, error: null };
    }
  });

  const client = Object.assign(mock.client, {
    auth: { getUser: async () => ({ data: { user: { id: USER_ID } } }) },
    storage: {
      from: () => ({
        upload: async () => ({ error: null }),
        getPublicUrl: () => ({ data: { publicUrl: "https://storage.example.com/fict.pdf" } }),
      }),
    },
  });
  state.client = client;
  return mock.calls;
}

const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

async function runScheduled() {
  const tasks = state.scheduled.splice(0);
  for (const task of tasks) await task();
}

function sentEvents(): WebhookEvent[] {
  return fetchMock.mock.calls.map(([, init]) => JSON.parse(init?.body as string) as WebhookEvent);
}

function uploadForm() {
  const form = new FormData();
  form.set("assetId", ASSET_ID);
  form.set("file", new File(["fictional cv"], "cv-v2.pdf", { type: "application/pdf" }));
  return form;
}

beforeEach(() => {
  state.scheduled.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TRILHO_WEBHOOK_URL", URL_);
  vi.stubEnv("TRILHO_WEBHOOK_SECRET", "whsec-fictional-actions");
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const reviewer = (reviewer_type: string) => ({ role: "reviewer", reviewer_type, source: null });

describe("reviewer decisions on a Trilho review", () => {
  it("approving a step with steps left sends step_changed, after the response", async () => {
    const calls = setup({ profile: reviewer("peer"), currentStep: 1, trilho: true });
    const result = await approveStepAction(ASSET_ID, INSTANCE_ID, 1, VERSION_ID, null);
    expect(result).toEqual({ status: "advanced", nextStep: 2 });

    expect(findCall(calls, "record_trilho_event", "rpc")?.payload).toEqual({ p_asset_id: ASSET_ID, p_type: "step_changed" });
    expect(fetchMock).not.toHaveBeenCalled();
    await runScheduled();
    expect(sentEvents()).toHaveLength(1);
    expect(sentEvents()[0]).toMatchObject({ type: "step_changed", sequence: 7, data: { currentStep: 2, currentStepName: "Career Service review" } });
  });

  it("approving the last step sends approved", async () => {
    const calls = setup({ profile: reviewer("mentor"), currentStep: 3, trilho: true });
    const result = await approveStepAction(ASSET_ID, INSTANCE_ID, 3, VERSION_ID, null);
    expect(result).toEqual({ status: "fully_approved" });
    expect(findCall(calls, "record_trilho_event", "rpc")?.payload).toEqual({ p_asset_id: ASSET_ID, p_type: "approved" });
    await runScheduled();
    expect(sentEvents()[0]).toMatchObject({ type: "approved", data: { status: "approved", version: 1 } });
  });

  it("requesting changes sends changes_requested", async () => {
    const calls = setup({ profile: reviewer("career_service"), currentStep: 2, trilho: true });
    await requestChangesAction(ASSET_ID, INSTANCE_ID, 2, VERSION_ID, "Shorten the summary.");
    expect(findCall(calls, "record_trilho_event", "rpc")?.payload).toEqual({ p_asset_id: ASSET_ID, p_type: "changes_requested" });
    await runScheduled();
    expect(sentEvents()[0]).toMatchObject({ type: "changes_requested", data: { status: "changes_requested", currentStep: 2 } });
  });

  it("a webhook failure never fails the reviewer's action", async () => {
    setup({ profile: reviewer("peer"), currentStep: 1, trilho: true });
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const result = await approveStepAction(ASSET_ID, INSTANCE_ID, 1, VERSION_ID, null);
    expect(result).toEqual({ status: "advanced", nextStep: 2 });
  });
});

describe("marketing assets", () => {
  it("approving sends no webhook", async () => {
    setup({ profile: { role: "reviewer", reviewer_type: "brand", source: null }, currentStep: 1, trilho: false });
    await approveStepAction(ASSET_ID, INSTANCE_ID, 1, VERSION_ID, null);
    await runScheduled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a new version restarts at step 1 and sends no webhook", async () => {
    const calls = setup({ profile: { role: "creator", source: null }, pathSystemKey: null, trilho: false });
    const result = await uploadNewVersionAction(uploadForm());
    expect(result).toEqual({ success: true });

    const instanceUpdate = calls.find((c) => c.table === "approval_instances" && c.op === "update");
    expect(instanceUpdate?.payload).toEqual({ status: "in_progress", current_step: 1 });
    await runScheduled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("student's next version on a Trilho review", () => {
  it("resumes at the step that requested changes and sends new_version", async () => {
    const calls = setup({
      profile: { role: "creator", source: "trilho" },
      assetStatus: "changes_requested",
      pathSystemKey: "trilho_document_review",
      currentStep: 2,
      trilho: true,
    });
    const result = await uploadDocumentAction(uploadForm());
    expect(result).toEqual({ success: true });

    const instanceUpdate = calls.find((c) => c.table === "approval_instances" && c.op === "update");
    expect(instanceUpdate?.payload).toEqual({ status: "in_progress" });
    expect(findCall(calls, "record_trilho_event", "rpc")?.payload).toEqual({ p_asset_id: ASSET_ID, p_type: "new_version" });
    await runScheduled();
    expect(sentEvents()[0]).toMatchObject({ type: "new_version", data: { currentStep: 2, currentStepName: "Career Service review" } });
  });
});
