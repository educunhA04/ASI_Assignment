import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClientSystem } from "@/types/trilho";
import { toIntegrationError } from "./errors";

const TABLE = "idempotency_keys";
export const RETENTION_MS = 24 * 60 * 60 * 1000;
// A reservation still "in progress" after this long belongs to a request that died.
export const ABANDONED_AFTER_MS = 60 * 1000;

export type ReserveResult =
  | { kind: "reserved" }
  | { kind: "replay"; status: number; body: unknown }
  | { kind: "conflict"; reason: "different_body" | "in_progress" };

interface StoredKey {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  created_at: string;
}

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

export function hashIdempotencyKey(key: string): string {
  return sha256(key);
}

export function hashRequestBody(body: unknown): string {
  return sha256(canonicalJson(body));
}

export async function reserveIdempotencyKey(
  client: SupabaseClient,
  system: ClientSystem,
  keyHash: string,
  requestHash: string,
  now: Date = new Date()
): Promise<ReserveResult> {
  const expiredBefore = new Date(now.getTime() - RETENTION_MS).toISOString();

  // Best-effort retention cleanup; a failure here must not block the request.
  await client.from(TABLE).delete().eq("client_system", system).lt("created_at", expiredBefore);

  const { error: insertError } = await client
    .from(TABLE)
    .insert({ client_system: system, key_hash: keyHash, request_hash: requestHash });
  if (!insertError) return { kind: "reserved" };
  if (insertError.code !== "23505") throw toIntegrationError(insertError, "idempotency reserve");

  const { data, error: readError } = await client
    .from(TABLE)
    .select("request_hash, response_status, response_body, created_at")
    .eq("client_system", system)
    .eq("key_hash", keyHash)
    .maybeSingle();
  if (readError) throw toIntegrationError(readError, "idempotency read");

  const existing = data as StoredKey | null;
  if (!existing) return { kind: "conflict", reason: "in_progress" };

  const age = now.getTime() - new Date(existing.created_at).getTime();
  const expired = age > RETENTION_MS;
  const sameBody = existing.request_hash === requestHash;
  const inProgress = existing.response_status === null;

  if (expired || (sameBody && inProgress && age > ABANDONED_AFTER_MS)) {
    return takeOver(client, system, keyHash, requestHash, existing.created_at, now);
  }
  if (!sameBody) return { kind: "conflict", reason: "different_body" };
  if (inProgress) return { kind: "conflict", reason: "in_progress" };
  return { kind: "replay", status: existing.response_status as number, body: existing.response_body };
}

// Optimistic takeover: only succeeds if nobody else reset the row since we read it.
async function takeOver(
  client: SupabaseClient,
  system: ClientSystem,
  keyHash: string,
  requestHash: string,
  previousCreatedAt: string,
  now: Date
): Promise<ReserveResult> {
  const { data, error } = await client
    .from(TABLE)
    .update({ request_hash: requestHash, response_status: null, response_body: null, created_at: now.toISOString() })
    .eq("client_system", system)
    .eq("key_hash", keyHash)
    .eq("created_at", previousCreatedAt)
    .select("key_hash");
  if (error) throw toIntegrationError(error, "idempotency takeover");
  return Array.isArray(data) && data.length > 0 ? { kind: "reserved" } : { kind: "conflict", reason: "in_progress" };
}

export async function completeIdempotencyKey(
  client: SupabaseClient,
  system: ClientSystem,
  keyHash: string,
  status: number,
  body: unknown
): Promise<void> {
  const { error } = await client
    .from(TABLE)
    .update({ response_status: status, response_body: body })
    .eq("client_system", system)
    .eq("key_hash", keyHash);
  if (error) throw toIntegrationError(error, "idempotency complete");
}

export async function releaseIdempotencyKey(client: SupabaseClient, system: ClientSystem, keyHash: string): Promise<void> {
  await client.from(TABLE).delete().eq("client_system", system).eq("key_hash", keyHash);
}
