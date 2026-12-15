import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseMock, filterValue, type QueryCall } from "./supabase-mock";
import { hashAccessToken } from "@/lib/integration/access-links";

const db = vi.hoisted(() => ({ client: null as unknown }));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => db.client as SupabaseClient,
}));

import { POST } from "@/app/api/v1/review-requests/[id]/access-links/route";

const API_KEY = "test-key-fictional-0001";
const IDEM_KEY = "9c1e4b7a-2f3d-4e5a-8b6c-7d8e9f0a1b2c";
const BASE_URL = "https://greenlight.example.com";

const RR_ID = "0b8f7c2e-5a41-4d3b-9e6f-2c1a7d8e9f00";
const OTHER_RR_ID = "1c9a8d3f-6b52-4e4c-8f70-3d2b8e9fa011";
const FOREIGN_RR_ID = "2d0b9e40-7c63-4f5d-9081-4e3c9f0ab122";

interface IdemRow {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  created_at: string;
}

function createFakeDb() {
  const idem = new Map<string, IdemRow>();
  const accessLinks: { review_request_id: string; token_hash: string; expires_at: string }[] = [];
  const reviewRequests = [
    { id: RR_ID, asset_id: "asset-1", client_system: "trilho" },
    { id: OTHER_RR_ID, asset_id: "asset-2", client_system: "trilho" },
    { id: FOREIGN_RR_ID, asset_id: "asset-3", client_system: "another_system" },
  ];
  const assetStatus: Record<string, string> = { "asset-1": "in_review", "asset-2": "in_review", "asset-3": "draft" };
  const idemKey = (call: QueryCall) => `${filterValue(call, "client_system")}|${filterValue(call, "key_hash")}`;

  const { client, calls } = createSupabaseMock((call) => {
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
      case "assets":
        return { data: { status: assetStatus[filterValue(call, "id") as string] }, error: null };
      case "trilho_access_links":
        if (call.op === "insert") accessLinks.push(call.payload as (typeof accessLinks)[number]);
        return { data: null, error: null };
      default:
        return { data: null, error: null };
    }
  });

  return { client, calls, idem, accessLinks, assetStatus };
}

let fake: ReturnType<typeof createFakeDb>;

function post(id: string, headers: Record<string, string> = {}) {
  return POST(
    new Request(`http://localhost:3000/api/v1/review-requests/${id}/access-links`, {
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

function tokenOf(url: string): string {
  return new URL(url).searchParams.get("token") ?? "";
}

beforeEach(() => {
  fake = createFakeDb();
  db.client = fake.client;
  vi.stubEnv("TRILHO_API_KEY", API_KEY);
  vi.stubEnv("APP_BASE_URL", BASE_URL);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("POST /api/v1/review-requests/{id}/access-links", () => {
  it("rejects a missing or wrong API key with 401", async () => {
    await expectProblem(await post(RR_ID, { authorization: "" }), 401);
    await expectProblem(await post(RR_ID, { authorization: "Bearer wrong" }), 401);
    expect(fake.calls).toHaveLength(0);
  });

  it("requires an Idempotency-Key (400)", async () => {
    const body = await expectProblem(await post(RR_ID, { "idempotency-key": "" }), 400);
    expect(body.detail).toBe("The Idempotency-Key header is required.");
  });

  it("returns 404 for a non-UUID id, an unknown id and another system's request", async () => {
    for (const id of ["rr_7d1e0c94", "3e1c0a51-8d74-4a6e-a192-5f4daa1bc233", FOREIGN_RR_ID]) {
      await expectProblem(await post(id, { "idempotency-key": `k-${id}` }), 404);
    }
    expect(fake.accessLinks).toHaveLength(0);
  });

  it("creates a 15-minute link and stores only its hash", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T16:20:00.000Z"), toFake: ["Date"] });
    const res = await post(RR_ID);
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toBe("application/json");
    const body = (await res.json()) as { url: string; expiresAt: string };

    expect(body.expiresAt).toBe("2026-12-14T16:35:00.000Z");
    expect(body.url).toMatch(/^https:\/\/greenlight\.example\.com\/trilho\/open\?token=[A-Za-z0-9_-]{43}$/);

    const token = tokenOf(body.url);
    expect(fake.accessLinks).toEqual([
      { review_request_id: RR_ID, token_hash: hashAccessToken(token), expires_at: "2026-12-14T16:35:00.000Z" },
    ]);
    const stored = [...fake.idem.values()][0];
    expect(stored.response_status).toBe(201);
    expect(stored.response_body).toEqual({ expiresAt: "2026-12-14T16:35:00.000Z" });
    expect(JSON.stringify(stored)).not.toContain(token);
  });

  it("also creates a link for an approved review (read-only in the portal)", async () => {
    fake.assetStatus["asset-1"] = "approved";
    expect((await post(RR_ID)).status).toBe(201);
  });

  it("returns 409 for a cancelled (archived) review, and replays it", async () => {
    fake.assetStatus["asset-1"] = "archived";
    const first = await expectProblem(await post(RR_ID), 409);
    expect(first.detail).toBe("This review request is cancelled.");
    const again = await expectProblem(await post(RR_ID), 409);
    expect(again.detail).toBe(first.detail);
    expect(fake.accessLinks).toHaveLength(0);
  });

  it("replays the same key with a fresh token and the original expiry", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T16:20:00.000Z"), toFake: ["Date"] });
    const first = (await (await post(RR_ID)).json()) as { url: string; expiresAt: string };

    vi.setSystemTime(new Date("2026-12-14T16:25:00.000Z"));
    const res = await post(RR_ID);
    expect(res.status).toBe(201);
    const second = (await res.json()) as { url: string; expiresAt: string };

    expect(second.expiresAt).toBe(first.expiresAt);
    expect(tokenOf(second.url)).not.toBe(tokenOf(first.url));
    expect(fake.accessLinks).toHaveLength(2);
    expect(fake.accessLinks.every((l) => l.expires_at === "2026-12-14T16:35:00.000Z")).toBe(true);
  });

  it("returns 409 when the same key is reused for another review request", async () => {
    expect((await post(RR_ID)).status).toBe(201);
    const body = await expectProblem(await post(OTHER_RR_ID), 409);
    expect(body.detail).toBe("This Idempotency-Key was used with a different request body.");
    expect(fake.accessLinks).toHaveLength(1);
  });

  it("returns 500 and stores nothing when APP_BASE_URL is not configured", async () => {
    vi.stubEnv("APP_BASE_URL", "");
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expectProblem(await post(RR_ID), 500);
    expect(fake.idem.size).toBe(0);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("APP_BASE_URL"));
  });

  it("never logs the token or the URL", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined)
    );
    const body = (await (await post(RR_ID)).json()) as { url: string };
    await post(RR_ID);
    const logged = spies.flatMap((s) => s.mock.calls.flat()).map(String).join("\n");
    expect(logged).not.toContain(tokenOf(body.url));
    expect(logged).not.toContain(BASE_URL);
  });
});
