import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import {
  ACCESS_LINK_TTL_MS,
  accessLinkExpiry,
  buildAccessUrl,
  createAccessLink,
  findValidAccessLink,
  generateAccessToken,
  hashAccessToken,
  isWellFormedToken,
} from "@/lib/integration/access-links";
import { createSupabaseMock, filterValue, findCall } from "./supabase-mock";

const NOW = new Date("2026-12-14T16:20:00.000Z");

const reviewRequest = {
  id: "0b8f7c2e-5a41-4d3b-9e6f-2c1a7d8e9f00",
  asset_id: "a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a",
  client_system: "trilho",
  external_user_id: "usr_fict_0001",
  display_name: "Student A (fictional)",
};

// A fake table: rows keyed by token hash, filtered by the expiry the query asks for.
function linkStore() {
  const rows = new Map<string, { expires_at: string }>();
  const { client, calls } = createSupabaseMock((call) => {
    if (call.table !== "trilho_access_links") return { data: null, error: null };
    if (call.op === "insert") {
      const p = call.payload as { token_hash: string; expires_at: string };
      rows.set(p.token_hash, { expires_at: p.expires_at });
      return { data: null, error: null };
    }
    const row = rows.get(filterValue(call, "token_hash") as string);
    const after = filterValue(call, "expires_at:gt") as string;
    if (!row || new Date(row.expires_at) <= new Date(after)) return { data: null, error: null };
    return { data: { expires_at: row.expires_at, review_request: reviewRequest }, error: null };
  });
  return { client, calls, rows };
}

describe("access tokens", () => {
  it("are 32 random bytes in base64url", () => {
    const token = generateAccessToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    expect(isWellFormedToken(token)).toBe(true);
  });

  it("are unique", () => {
    const tokens = new Set(Array.from({ length: 200 }, generateAccessToken));
    expect(tokens.size).toBe(200);
  });

  it("are stored as their SHA-256 hex, never as themselves", () => {
    const token = generateAccessToken();
    const hash = hashAccessToken(token);
    expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
  });

  it("expire 15 minutes after creation", () => {
    expect(ACCESS_LINK_TTL_MS).toBe(15 * 60 * 1000);
    expect(accessLinkExpiry(NOW).toISOString()).toBe("2026-12-14T16:35:00.000Z");
  });

  it("build the /trilho/open URL from APP_BASE_URL", () => {
    expect(buildAccessUrl("https://greenlight.example.com/", "abc_-")).toBe(
      "https://greenlight.example.com/trilho/open?token=abc_-"
    );
  });
});

describe("createAccessLink", () => {
  it("inserts only the hash and returns the raw token once", async () => {
    const { client, calls } = linkStore();
    const link = await createAccessLink(client, reviewRequest.id, accessLinkExpiry(NOW));

    const insert = findCall(calls, "trilho_access_links", "insert");
    const payload = insert?.payload as Record<string, string>;
    expect(payload).toEqual({
      review_request_id: reviewRequest.id,
      token_hash: hashAccessToken(link.token),
      expires_at: "2026-12-14T16:35:00.000Z",
    });
    expect(JSON.stringify(payload)).not.toContain(link.token);
    expect(link.expiresAt).toBe("2026-12-14T16:35:00.000Z");
  });
});

describe("findValidAccessLink", () => {
  it("resolves a valid link and can be reused within 15 minutes", async () => {
    const { client } = linkStore();
    const { token } = await createAccessLink(client, reviewRequest.id, accessLinkExpiry(NOW));

    const expected = {
      reviewRequestId: reviewRequest.id,
      assetId: reviewRequest.asset_id,
      clientSystem: "trilho",
      externalUserId: "usr_fict_0001",
      displayName: "Student A (fictional)",
    };
    expect(await findValidAccessLink(client, token, new Date(NOW.getTime() + 60_000))).toEqual(expected);
    expect(await findValidAccessLink(client, token, new Date(NOW.getTime() + 14 * 60_000))).toEqual(expected);
  });

  it("rejects an expired link", async () => {
    const { client } = linkStore();
    const { token } = await createAccessLink(client, reviewRequest.id, accessLinkExpiry(NOW));
    expect(await findValidAccessLink(client, token, new Date(NOW.getTime() + ACCESS_LINK_TTL_MS))).toBeNull();
    expect(await findValidAccessLink(client, token, new Date(NOW.getTime() + 60 * 60_000))).toBeNull();
  });

  it("rejects an unknown token", async () => {
    const { client } = linkStore();
    expect(await findValidAccessLink(client, generateAccessToken(), NOW)).toBeNull();
  });

  it("rejects a malformed or missing token without querying", async () => {
    const { client, calls } = linkStore();
    for (const token of [null, undefined, "", "short", "x".repeat(44), `${"a".repeat(42)}!`]) {
      expect(await findValidAccessLink(client, token, NOW)).toBeNull();
    }
    expect(calls).toHaveLength(0);
  });
});
