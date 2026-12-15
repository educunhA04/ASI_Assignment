import { describe, it, expect } from "vitest";
import {
  completeIdempotencyKey,
  hashIdempotencyKey,
  hashRequestBody,
  releaseIdempotencyKey,
  reserveIdempotencyKey,
} from "@/lib/integration/idempotency";
import { IntegrationError } from "@/lib/integration/errors";
import { createSupabaseMock, filterValue, findCall, type QueryCall } from "./supabase-mock";

const NOW = new Date("2026-12-14T10:00:00Z");
const KEY = "5b2f8e9c-1d4a-4f7b-a6c3-0e8d2b7f9a15";
const KEY_HASH = hashIdempotencyKey(KEY);
const BODY_HASH = hashRequestBody({ a: 1, b: { c: 2 } });

interface StoredRow {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  created_at: string;
}

function mockWithExisting(existing: StoredRow | null, takeoverRows: unknown[] = [{}]) {
  return createSupabaseMock((call: QueryCall) => {
    if (call.table !== "idempotency_keys") return { data: null, error: null };
    if (call.op === "insert") {
      return existing ? { data: null, error: { code: "23505", message: "duplicate key" } } : { data: null, error: null };
    }
    if (call.op === "select") return { data: existing, error: null };
    if (call.op === "update") return { data: takeoverRows, error: null };
    return { data: null, error: null };
  });
}

describe("hashing", () => {
  it("hashes the request body canonically (key order does not matter)", () => {
    expect(hashRequestBody({ b: { c: 2 }, a: 1 })).toBe(BODY_HASH);
    expect(hashRequestBody({ a: 1, b: { c: 3 } })).not.toBe(BODY_HASH);
    expect(hashRequestBody([1, 2])).not.toBe(hashRequestBody([2, 1]));
  });

  it("never stores the raw Idempotency-Key", () => {
    expect(KEY_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(KEY_HASH).not.toContain(KEY);
  });
});

describe("reserveIdempotencyKey", () => {
  it("reserves a new key and stores only its hash", async () => {
    const { client, calls } = mockWithExisting(null);
    const res = await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);

    expect(res).toEqual({ kind: "reserved" });
    const insert = findCall(calls, "idempotency_keys", "insert");
    expect(insert?.payload).toEqual({ client_system: "trilho", key_hash: KEY_HASH, request_hash: BODY_HASH });
    expect(JSON.stringify(calls)).not.toContain(KEY);
  });

  it("deletes this system's keys older than 24 hours", async () => {
    const { client, calls } = mockWithExisting(null);
    await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);

    const cleanup = findCall(calls, "idempotency_keys", "delete");
    expect(filterValue(cleanup, "client_system")).toBe("trilho");
    expect(filterValue(cleanup, "created_at:lt")).toBe("2026-12-13T10:00:00.000Z");
  });

  it("replays the stored response for the same key and the same body", async () => {
    const stored = { id: "rr-1", status: "awaiting_upload" };
    const { client } = mockWithExisting({
      request_hash: BODY_HASH,
      response_status: 201,
      response_body: stored,
      created_at: "2026-12-14T09:59:00Z",
    });

    const res = await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);
    expect(res).toEqual({ kind: "replay", status: 201, body: stored });
  });

  it("returns a conflict for the same key with a different body", async () => {
    const { client } = mockWithExisting({
      request_hash: hashRequestBody({ other: true }),
      response_status: 201,
      response_body: {},
      created_at: "2026-12-14T09:59:00Z",
    });

    const res = await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);
    expect(res).toEqual({ kind: "conflict", reason: "different_body" });
  });

  it("returns a conflict while the first request is still running", async () => {
    const { client } = mockWithExisting({
      request_hash: BODY_HASH,
      response_status: null,
      response_body: null,
      created_at: "2026-12-14T09:59:50Z",
    });

    const res = await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);
    expect(res).toEqual({ kind: "conflict", reason: "in_progress" });
  });

  it("takes over an abandoned in-progress reservation for the same body", async () => {
    const { client, calls } = mockWithExisting({
      request_hash: BODY_HASH,
      response_status: null,
      response_body: null,
      created_at: "2026-12-14T09:55:00Z",
    });

    const res = await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);
    expect(res).toEqual({ kind: "reserved" });
    expect(findCall(calls, "idempotency_keys", "update")?.payload).toMatchObject({
      request_hash: BODY_HASH,
      response_status: null,
    });
  });

  it("treats a key older than 24 hours as new, even with a different body", async () => {
    const { client } = mockWithExisting({
      request_hash: hashRequestBody({ other: true }),
      response_status: 201,
      response_body: {},
      created_at: "2026-12-13T09:00:00Z",
    });

    const res = await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);
    expect(res).toEqual({ kind: "reserved" });
  });

  it("reports in-progress when another request won the takeover race", async () => {
    const { client } = mockWithExisting(
      { request_hash: BODY_HASH, response_status: null, response_body: null, created_at: "2026-12-14T09:00:00Z" },
      []
    );

    const res = await reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW);
    expect(res).toEqual({ kind: "conflict", reason: "in_progress" });
  });

  it("throws an IntegrationError on other database errors", async () => {
    const { client } = createSupabaseMock((call) =>
      call.op === "insert" ? { data: null, error: { code: "XX000", message: "boom" } } : { data: null, error: null }
    );
    await expect(reserveIdempotencyKey(client, "trilho", KEY_HASH, BODY_HASH, NOW)).rejects.toBeInstanceOf(
      IntegrationError
    );
  });
});

describe("complete / release", () => {
  it("stores the final response for the key", async () => {
    const { client, calls } = createSupabaseMock();
    await completeIdempotencyKey(client, "trilho", KEY_HASH, 201, { id: "rr-1" });

    const update = findCall(calls, "idempotency_keys", "update");
    expect(update?.payload).toEqual({ response_status: 201, response_body: { id: "rr-1" } });
    expect(filterValue(update, "key_hash")).toBe(KEY_HASH);
    expect(filterValue(update, "client_system")).toBe("trilho");
  });

  it("deletes the reservation so the client can retry after a server error", async () => {
    const { client, calls } = createSupabaseMock();
    await releaseIdempotencyKey(client, "trilho", KEY_HASH);

    const del = findCall(calls, "idempotency_keys", "delete");
    expect(filterValue(del, "key_hash")).toBe(KEY_HASH);
  });
});
