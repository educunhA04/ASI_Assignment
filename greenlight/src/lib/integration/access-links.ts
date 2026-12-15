import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClientSystem, ResolvedAccessLink } from "@/types/trilho";
import { toIntegrationError } from "./errors";

const TABLE = "trilho_access_links";
export const ACCESS_LINK_TTL_MS = 15 * 60 * 1000;
const TOKEN_BYTES = 32;
// 32 bytes in base64url without padding = 43 characters.
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateAccessToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isWellFormedToken(token: string | null | undefined): token is string {
  return typeof token === "string" && TOKEN_PATTERN.test(token);
}

export function accessLinkExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + ACCESS_LINK_TTL_MS);
}

export function buildAccessUrl(baseUrl: string, token: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  return `${base}/trilho/open?token=${encodeURIComponent(token)}`;
}

// Stores only the hash. The raw token is returned once, to go into the URL.
export async function createAccessLink(
  client: SupabaseClient,
  reviewRequestId: string,
  expiresAt: Date
): Promise<{ token: string; expiresAt: string }> {
  const token = generateAccessToken();
  const { error } = await client.from(TABLE).insert({
    review_request_id: reviewRequestId,
    token_hash: hashAccessToken(token),
    expires_at: expiresAt.toISOString(),
  });
  if (error) throw toIntegrationError(error, "create access link");
  return { token, expiresAt: expiresAt.toISOString() };
}

interface AccessLinkLookupRow {
  expires_at: string;
  review_request: {
    id: string;
    asset_id: string;
    client_system: ClientSystem;
    external_user_id: string;
    display_name: string;
  } | null;
}

// Links are reusable until they expire, so a valid lookup does not consume the row.
export async function findValidAccessLink(
  client: SupabaseClient,
  token: string | null | undefined,
  now: Date = new Date()
): Promise<ResolvedAccessLink | null> {
  if (!isWellFormedToken(token)) return null;

  const { data, error } = await client
    .from(TABLE)
    .select("expires_at, review_request:trilho_review_requests(id, asset_id, client_system, external_user_id, display_name)")
    .eq("token_hash", hashAccessToken(token))
    .gt("expires_at", now.toISOString())
    .maybeSingle();
  if (error) throw toIntegrationError(error, "read access link");

  const row = data as AccessLinkLookupRow | null;
  if (!row?.review_request) return null;
  if (new Date(row.expires_at).getTime() <= now.getTime()) return null;

  const rr = row.review_request;
  return {
    reviewRequestId: rr.id,
    assetId: rr.asset_id,
    clientSystem: rr.client_system,
    externalUserId: rr.external_user_id,
    displayName: rr.display_name,
  };
}
