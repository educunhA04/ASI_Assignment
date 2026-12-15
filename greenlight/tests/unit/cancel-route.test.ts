import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";
import { createSupabaseMock, filterValue, type QueryCall } from "./supabase-mock";
import type { ReviewRequest, TrilhoEventSnapshot, WebhookEvent } from "@/types/trilho";

const state = vi.hoisted(() => ({
  client: null as unknown,
  scheduled: [] as (() => Promise<void>)[],
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => state.client as SupabaseClient }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => { state.scheduled.push(task); } }));

import { POST } from "@/app/api/v1/review-requests/[id]/cancel/route";

const API_KEY = "test-key-fictional-0001";
const IDEM_KEY = "4a7c1e9b-3d2f-4b6a-9c8e-0f1a2b3c4d5e";
const SECRET = "whsec-fictional-cancel";
const WEBHOOK_URL = "https://trilho.example.com/api/v1/webhooks/greenlight";

const RR_ID = "0b8f7c2e-5a41-4d3b-9e6f-2c1a7d8e9f00";
const FOREIGN_RR_ID = "2d0b9e40-7c63-4f5d-9081-4e3c9f0ab122";
const APP_ID = "8a0d4e7b-2c61-4f0e-b3d5-6e9f1c2a7b38";

interface IdemRow {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  created_at: string;
}

function createFakeDb() {
  const idem = new Map<string, IdemRow>();
  const reviewRequests = [
    { id: RR_ID, asset_id: "asset-1", client_system: "trilho", external_application_id: APP_ID },
    { id: FOREIGN_RR_ID, asset_id: "asset-3", client_system: "another_system", external_application_id: "other" },
  ];
  const db = { assetStatus: "in_review", sequence: 1, cancelCalls: 0 };
  const idemKey = (call: QueryCall) => `${filterValue(call, "client_system")}|${filterValue(call, "key_hash")}`;

  const { client, calls } = createSupabaseMock((call) => {
    if (call.op === "rpc" && call.table === "cancel_trilho_review_request") {
      db.cancelCalls++;
      const { p_id, p_client_system } = call.payload as { p_id: string; p_client_system: string };
      const row = reviewRequests.find((r) => r.id === p_id && r.client_system === p_client_system);
      if (!row) return { data: { kind: "not_found" }, error: null };
      if (db.assetStatus === "approved" || db.assetStatus === "archived") return { data: { kind: "final" }, error: null };
      db.assetStatus = "archived";
      db.sequence++;
      const snapshot: TrilhoEventSnapshot = {
        event_id: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
        type: "cancelled",
        sequence: db.sequence,
        occurred_at: "2026-12-14T11:05:00Z",
        link: { id: RR_ID, external_application_id: APP_ID, sequence: db.sequence, created_at: "2026-12-14T10:00:00Z", updated_at: "2026-12-14T11:05:00Z" },
        asset_status: "archived",
        steps: [
          { step_order: 1, reviewer_type: "peer" },
          { step_order: 2, reviewer_type: "career_service" },
          { step_order: 3, reviewer_type: "mentor" },
        ],
        versions: [{ version_num: 1, is_current: true }],
        instance: { current_step: 1, status: "cancelled" },
      };
      return { data: { kind: "cancelled", snapshot }, error: null };
    }
    switch (call.table) {
      case "idempotency_keys": {
        if (call.op === "insert") {
          const p = call.payload as { client_system: string; key_hash: string; request_hash: string };
          const k = `${p.client_system}|${p.key_hash}`;
          if (idem.has(k)) return { data: null, error: { code: "23505", message: "duplicate key" } };
          idem.set(k, { request_hash: p.request_hash, response_status: null, response_body: null, created_at: new Date().toISOString() });
          return { data: null, error: null };
        }
        if (call.op === "select") return { data: idem.get(idemKey(call)) ?? null, error: null };
        if (call.op === "update") {
          const row = idem.get(idemKey(call));
          if (row) Object.assign(row, call.payload);
          return { data: row ? [row] : [], error: null };
        }
        if (call.op === "delete" && filterValue(call, "key_hash")) idem.delete(idemKey(call));
        return { data: null, error: null };
      }
      case "trilho_review_requests": {
        const row = reviewRequests.find(
          (r) => r.id === filterValue(call, "id") && r.client_system === filterValue(call, "client_system")
        );
        return { data: row ?? null, error: null };
      }
      default:
        return { data: null, error: null };
    }
  });

  return { client, calls, idem, db };
}

let fake: ReturnType<typeof createFakeDb>;
const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));

function post(id: string, headers: Record<string, string> = {}) {
  return POST(
    new Request(`http://localhost:3000/api/v1/review-requests/${id}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${API_KEY}`, "idempotency-key": IDEM_KEY, ...headers },
    }),
    { params: Promise.resolve({ id }) }
  );
}

async function expectProblem(res: Response, status: number) {
  expect(res.status).toBe(status);
  expect(res.headers.get("content-type")).toBe("application/problem+json");
  return (await res.json()) as { detail: string };
}

async function runScheduled() {
  const tasks = state.scheduled.splice(0);
  for (const task of tasks) await task();
}

beforeEach(() => {
  fake = createFakeDb();
  state.client = fake.client;
  state.scheduled.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TRILHO_API_KEY", API_KEY);
  vi.stubEnv("TRILHO_WEBHOOK_URL", WEBHOOK_URL);
  vi.stubEnv("TRILHO_WEBHOOK_SECRET", SECRET);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/v1/review-requests/{id}/cancel", () => {
  it("rejects a missing or wrong API key with 401", async () => {
    await expectProblem(await post(RR_ID, { authorization: "" }), 401);
    await expectProblem(await post(RR_ID, { authorization: "Bearer wrong" }), 401);
    expect(fake.calls).toHaveLength(0);
  });

  it("requires an Idempotency-Key (400)", async () => {
    await expectProblem(await post(RR_ID, { "idempotency-key": "" }), 400);
    expect(fake.db.cancelCalls).toBe(0);
  });

  it("returns 404 for a non-UUID id, an unknown id and another system's request", async () => {
    for (const id of ["rr_2b9a51f0", "3e1c0a51-8d74-4a6e-a192-5f4daa1bc233", FOREIGN_RR_ID]) {
      const body = await expectProblem(await post(id, { "idempotency-key": `k-${id}` }), 404);
      expect(body.detail).toBe("Review request not found.");
    }
    expect(fake.db.cancelCalls).toBe(0);
  });

  it.each(["approved", "archived"])("returns 409 when the review is already %s", async (status) => {
    fake.db.assetStatus = status;
    const body = await expectProblem(await post(RR_ID), 409);
    expect(body.detail).toBe("The review request is already approved or cancelled.");
    await runScheduled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("cancels: 200 with the ReviewRequest in status cancelled", async () => {
    const res = await post(RR_ID);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    const body = (await res.json()) as ReviewRequest;
    expect(body).toEqual({
      id: RR_ID,
      externalApplicationId: APP_ID,
      status: "cancelled",
      currentStep: 1,
      totalSteps: 3,
      currentStepName: "Peer review",
      latestVersion: 1,
      approvedVersion: null,
      createdAt: "2026-12-14T10:00:00.000Z",
      updatedAt: "2026-12-14T11:05:00.000Z",
      sequence: 2,
    });
    expect(fake.calls.find((c) => c.op === "rpc")?.payload).toEqual({ p_id: RR_ID, p_client_system: "trilho" });
  });

  it("sends the signed cancelled event after the response", async () => {
    await post(RR_ID);
    expect(fetchMock).not.toHaveBeenCalled();
    await runScheduled();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(WEBHOOK_URL);
    const raw = init?.body as string;
    const event = JSON.parse(raw) as WebhookEvent;
    expect(event).toEqual({
      eventId: "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
      type: "cancelled",
      sequence: 2,
      occurredAt: "2026-12-14T11:05:00.000Z",
      reviewRequestId: RR_ID,
      externalApplicationId: APP_ID,
      data: { status: "cancelled", currentStep: 1, currentStepName: "Peer review", totalSteps: 3, version: 1 },
    });
    const headers = new Headers(init?.headers);
    const ts = headers.get("x-greenlight-timestamp") ?? "";
    expect(headers.get("x-greenlight-signature")).toBe(
      `sha256=${createHmac("sha256", SECRET).update(`${ts}.${raw}`).digest("hex")}`
    );
  });

  it("replays the same Idempotency-Key with the original 200 and sends no second event", async () => {
    const first = await (await post(RR_ID)).json();
    await runScheduled();

    const res = await post(RR_ID);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(first);
    await runScheduled();

    expect(fake.db.cancelCalls).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a new key after cancelling gets 409", async () => {
    expect((await post(RR_ID)).status).toBe(200);
    await expectProblem(await post(RR_ID, { "idempotency-key": "another-key-0002" }), 409);
  });

  it("returns 503 and releases the key when the database is unreachable", async () => {
    const failing = createSupabaseMock(() => ({ data: null, error: { code: "PGRST001", message: "could not connect" } }));
    // Keep the lookups working, fail only the cancel RPC.
    state.client = Object.assign(Object.create(fake.client) as SupabaseClient, { rpc: failing.client.rpc });
    await expectProblem(await post(RR_ID), 503);
    expect(fake.idem.size).toBe(0);
  });
});
