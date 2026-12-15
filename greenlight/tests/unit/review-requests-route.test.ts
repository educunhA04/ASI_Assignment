import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseMock, filterValue, type QueryCall } from "./supabase-mock";

const db = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client as SupabaseClient,
}));

import { POST } from "@/app/api/v1/review-requests/route";
import { GET } from "@/app/api/v1/review-requests/[id]/route";

const API_KEY = "test-key-fictional-0001";
const IDEM_KEY = "5b2f8e9c-1d4a-4f7b-a6c3-0e8d2b7f9a15";

const contractExample = {
  externalApplicationId: "3f6c2a1e-8b4d-4c3a-9e2f-1a7b5d9c0e41",
  documentType: "cover_letter",
  job: { company: "Lumen Energy", role: "Operations Trainee", jobType: "Trainee programme", deadline: "2027-01-15" },
  student: { externalUserId: "usr_fict_0001", displayName: "Student A (fictional)" },
};

interface LinkRow {
  id: string;
  asset_id: string;
  client_system: string;
  external_application_id: string;
  document_type: string;
  sequence: number;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface IdemRow {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  created_at: string;
}

type RpcMode = "ok" | "network" | "error";

function createFakeDb() {
  const idem = new Map<string, IdemRow>();
  const links: LinkRow[] = [];
  const state = { rpcMode: "ok" as RpcMode, rpcCalls: 0 };

  const idemKey = (call: QueryCall) => `${filterValue(call, "client_system")}|${filterValue(call, "key_hash")}`;

  const { client, calls } = createSupabaseMock((call) => {
    switch (call.table) {
      case "idempotency_keys": {
        if (call.op === "insert") {
          const p = call.payload as { client_system: string; key_hash: string; request_hash: string };
          const k = `${p.client_system}|${p.key_hash}`;
          if (idem.has(k)) return { data: null, error: { code: "23505", message: "duplicate key" } };
          idem.set(k, {
            request_hash: p.request_hash,
            response_status: null,
            response_body: null,
            created_at: new Date().toISOString(),
          });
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
      case "create_trilho_review_request": {
        state.rpcCalls += 1;
        if (state.rpcMode === "network") return { data: null, error: { message: "TypeError: fetch failed", code: "" } };
        if (state.rpcMode === "error") return { data: null, error: { message: "boom", code: "XX000" } };
        const args = call.payload as Record<string, string>;
        const active = links.some(
          (l) =>
            l.client_system === args.p_client_system &&
            l.external_application_id === args.p_external_application_id &&
            l.document_type === args.p_document_type &&
            l.closed_at === null
        );
        if (active) return { data: null, error: { code: "23505", message: "duplicate key value" } };
        const row: LinkRow = {
          id: randomUUID(),
          asset_id: randomUUID(),
          client_system: args.p_client_system,
          external_application_id: args.p_external_application_id,
          document_type: args.p_document_type,
          sequence: 0,
          closed_at: null,
          created_at: "2026-12-14T10:00:00+00:00",
          updated_at: "2026-12-14T10:00:00+00:00",
        };
        links.push(row);
        return { data: row, error: null };
      }
      case "trilho_review_requests": {
        const row = links.find(
          (l) => l.id === filterValue(call, "id") && l.client_system === filterValue(call, "client_system")
        );
        return { data: row ?? null, error: null };
      }
      case "assets":
        return { data: { status: "draft", approval_path_id: "path-trilho" }, error: null };
      case "approval_steps":
        return {
          data: [
            { step_order: 1, reviewer_type: "peer" },
            { step_order: 2, reviewer_type: "career_service" },
            { step_order: 3, reviewer_type: "mentor" },
          ],
          error: null,
        };
      case "asset_versions":
        return { data: [], error: null };
      case "approval_instances":
        return { data: null, error: null };
      default:
        return { data: null, error: null };
    }
  });

  return { client, calls, idem, links, state };
}

let fake: ReturnType<typeof createFakeDb>;

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost:3000/api/v1/review-requests", {
      method: "POST",
      headers: {
        authorization: `Bearer ${API_KEY}`,
        "idempotency-key": IDEM_KEY,
        "content-type": "application/json",
        ...headers,
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  );
}

function get(id: string, headers: Record<string, string> = { authorization: `Bearer ${API_KEY}` }) {
  return GET(new Request(`http://localhost:3000/api/v1/review-requests/${id}`, { headers }), {
    params: Promise.resolve({ id }),
  });
}

async function expectProblem(res: Response, status: number, title: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get("content-type")).toBe("application/problem+json");
  const body = (await res.json()) as Record<string, unknown>;
  expect(body).toMatchObject({ type: "about:blank", title, status });
  expect(typeof body.detail).toBe("string");
  return body;
}

beforeEach(() => {
  fake = createFakeDb();
  db.client = fake.client;
  vi.stubEnv("TRILHO_API_KEY", API_KEY);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/v1/review-requests", () => {
  it("rejects a missing API key with 401", async () => {
    const res = await post(contractExample, { authorization: "" });
    await expectProblem(res, 401, "Unauthorized");
    expect(fake.calls).toHaveLength(0);
  });

  it("rejects a wrong API key with 401", async () => {
    await expectProblem(await post(contractExample, { authorization: "Bearer wrong" }), 401, "Unauthorized");
  });

  it("requires an Idempotency-Key (400)", async () => {
    const body = await expectProblem(await post(contractExample, { "idempotency-key": "" }), 400, "Bad Request");
    expect(body.detail).toBe("The Idempotency-Key header is required.");
  });

  it("rejects invalid JSON with 400", async () => {
    await expectProblem(await post("{not json"), 400, "Bad Request");
  });

  it("rejects a body that fails validation with 422", async () => {
    const invalid = { ...contractExample, job: { company: "Lumen Energy", jobType: "Trainee programme" } };
    const body = await expectProblem(await post(invalid), 422, "Unprocessable Content");
    expect(body.detail).toBe("job.role is required.");
    expect(fake.state.rpcCalls).toBe(0);
  });

  it("creates the review request: 201 with the contract's ReviewRequest", async () => {
    const res = await post(contractExample);
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toBe("application/json");

    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toEqual({
      id: fake.links[0].id,
      externalApplicationId: contractExample.externalApplicationId,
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
    expect(res.headers.get("location")).toBe(`/api/v1/review-requests/${fake.links[0].id}`);

    const rpc = fake.calls.find((c) => c.op === "rpc");
    expect(rpc?.payload).toEqual({
      p_client_system: "trilho",
      p_external_application_id: contractExample.externalApplicationId,
      p_document_type: "cover_letter",
      p_external_user_id: "usr_fict_0001",
      p_display_name: "Student A (fictional)",
      p_job_company: "Lumen Energy",
      p_job_role: "Operations Trainee",
      p_job_type: "Trainee programme",
      p_job_deadline: "2027-01-15",
    });
  });

  it("creates a request without a deadline (launch date stays null)", async () => {
    const noDeadline = { ...contractExample, job: { company: "Lumen Energy", role: "Analyst", jobType: "Graduate" } };
    const res = await post(noDeadline);
    expect(res.status).toBe(201);
    const rpc = fake.calls.find((c) => c.op === "rpc");
    expect((rpc?.payload as Record<string, unknown>).p_job_deadline).toBeNull();
  });

  it("replays the stored response for the same key and body without doing the work again", async () => {
    const first = await post(contractExample);
    const second = await post(contractExample);

    expect(second.status).toBe(201);
    expect(await second.json()).toEqual(await first.json());
    expect(fake.state.rpcCalls).toBe(1);
  });

  it("returns 409 for the same key with a different body", async () => {
    await post(contractExample);
    const other = { ...contractExample, documentType: "cv" };
    const body = await expectProblem(await post(other), 409, "Conflict");
    expect(body.detail).toBe("This Idempotency-Key was used with a different request body.");
    expect(fake.state.rpcCalls).toBe(1);
  });

  it("returns 409 when an active request exists for the application + document type", async () => {
    await post(contractExample);
    const res = await post(contractExample, { "idempotency-key": "another-key-0002" });
    const body = await expectProblem(res, 409, "Conflict");
    expect(body.detail).toBe("An active review already exists for this application and document type.");

    // the 409 is stored too: a retry with the same key gets the same answer
    const retry = await post(contractExample, { "idempotency-key": "another-key-0002" });
    expect(retry.status).toBe(409);
    expect(fake.state.rpcCalls).toBe(2);
  });

  it("allows another document type for the same application", async () => {
    await post(contractExample);
    const res = await post({ ...contractExample, documentType: "cv" }, { "idempotency-key": "another-key-0003" });
    expect(res.status).toBe(201);
  });

  it("answers 503 with Retry-After when Supabase is unreachable, and frees the key", async () => {
    fake.state.rpcMode = "network";
    const res = await post(contractExample);
    await expectProblem(res, 503, "Service Unavailable");
    expect(res.headers.get("retry-after")).toBe("30");
    expect(fake.idem.size).toBe(0);

    fake.state.rpcMode = "ok";
    expect((await post(contractExample)).status).toBe(201);
  });

  it("answers 500 on an unexpected error, and frees the key", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fake.state.rpcMode = "error";
    await expectProblem(await post(contractExample), 500, "Internal Server Error");
    expect(fake.idem.size).toBe(0);
  });

  it("never logs the API key or the Idempotency-Key", async () => {
    const logged: unknown[] = [];
    for (const level of ["log", "info", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => logged.push(...args));
    }
    fake.state.rpcMode = "error";
    await post(contractExample);
    await post(contractExample, { authorization: "Bearer wrong-key-xyz" });

    const text = JSON.stringify(logged.map((x) => (x instanceof Error ? x.message : x)));
    expect(text).not.toContain(API_KEY);
    expect(text).not.toContain(IDEM_KEY);
    expect(text).not.toContain("wrong-key-xyz");
  });
});

describe("GET /api/v1/review-requests/{id}", () => {
  it("returns 200 with the ReviewRequest", async () => {
    await post(contractExample);
    const id = fake.links[0].id;

    const res = await get(id);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id, status: "awaiting_upload", totalSteps: 3, sequence: 0 });
  });

  it("returns 401 without an API key", async () => {
    await expectProblem(await get(randomUUID(), {}), 401, "Unauthorized");
  });

  it("returns 404 for an unknown id", async () => {
    const body = await expectProblem(await get(randomUUID()), 404, "Not Found");
    expect(body.detail).toBe("Review request not found.");
  });

  it("returns 404 for a review request created by another system", async () => {
    const id = randomUUID();
    fake.links.push({
      id,
      asset_id: randomUUID(),
      client_system: "another-system",
      external_application_id: "app-x",
      document_type: "cv",
      sequence: 0,
      closed_at: null,
      created_at: "2026-12-14T10:00:00Z",
      updated_at: "2026-12-14T10:00:00Z",
    });
    await expectProblem(await get(id), 404, "Not Found");
  });

  it("returns 404 for an id that is not a UUID, without querying", async () => {
    await expectProblem(await get("rr_7d1e0c94"), 404, "Not Found");
    expect(fake.calls).toHaveLength(0);
  });
});
