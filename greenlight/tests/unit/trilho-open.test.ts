import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseMock, filterValue } from "./supabase-mock";
import { generateAccessToken, hashAccessToken } from "@/lib/integration/access-links";
import { studentEmail } from "@/lib/integration/student-session";

const mocks = vi.hoisted(() => ({
  admin: null as unknown,
  verifyOtp: null as unknown as (args: { type: string; token_hash: string }) => Promise<{ error: { code: string } | null }>,
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.admin as SupabaseClient }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { verifyOtp: (args: { type: string; token_hash: string }) => mocks.verifyOtp(args) } }),
}));

import { GET } from "@/app/trilho/open/route";

const ASSET_ID = "a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a";
const EXTERNAL_USER_ID = "usr_fict_0001";

interface AuthUser {
  id: string;
  email: string;
  app_metadata: Record<string, unknown>;
}

function createWorld() {
  const now = Date.now();
  const links = new Map<string, string>(); // token hash → expires_at
  const profiles: { id: string; email: string; role: string; source: string; external_user_id: string }[] = [];
  const authUsers: AuthUser[] = [];
  const state = { assetStatus: "draft", createUserCalls: 0, profileInserts: 0, verifyError: false };

  const { client } = createSupabaseMock((call) => {
    switch (call.table) {
      case "trilho_access_links": {
        const expires = links.get(filterValue(call, "token_hash") as string);
        if (!expires || new Date(expires) <= new Date(filterValue(call, "expires_at:gt") as string)) {
          return { data: null, error: null };
        }
        return {
          data: {
            expires_at: expires,
            review_request: {
              id: "0b8f7c2e-5a41-4d3b-9e6f-2c1a7d8e9f00",
              asset_id: ASSET_ID,
              client_system: "trilho",
              external_user_id: EXTERNAL_USER_ID,
              display_name: "Student A (fictional)",
            },
          },
          error: null,
        };
      }
      case "assets":
        return { data: { status: state.assetStatus }, error: null };
      case "users": {
        if (call.op === "insert") {
          state.profileInserts += 1;
          const row = call.payload as (typeof profiles)[number];
          if (profiles.some((p) => p.id === row.id)) return { data: null, error: { code: "23505", message: "duplicate" } };
          profiles.push(row);
          return { data: null, error: null };
        }
        const row = profiles.find(
          (p) => p.source === filterValue(call, "source") && p.external_user_id === filterValue(call, "external_user_id")
        );
        return { data: row ? { id: row.id, email: row.email } : null, error: null };
      }
      default:
        return { data: null, error: null };
    }
  });

  const auth = {
    admin: {
      async createUser(args: { email: string; app_metadata: Record<string, unknown>; password?: string }) {
        state.createUserCalls += 1;
        expect(args.password).toBeUndefined();
        if (authUsers.some((u) => u.email === args.email)) return { data: { user: null }, error: { code: "email_exists" } };
        authUsers.push({ id: crypto.randomUUID(), email: args.email, app_metadata: args.app_metadata });
        return { data: { user: authUsers.at(-1) }, error: null };
      },
      async generateLink(args: { type: string; email: string }) {
        expect(args.type).toBe("magiclink");
        const user = authUsers.find((u) => u.email === args.email);
        if (!user) return { data: { user: null, properties: null }, error: { code: "user_not_found" } };
        return { data: { user, properties: { hashed_token: `hashed-${user.id}` } }, error: null };
      },
      async updateUserById(id: string, attrs: { app_metadata: Record<string, unknown> }) {
        const user = authUsers.find((u) => u.id === id);
        if (user) user.app_metadata = attrs.app_metadata;
        return { data: { user }, error: null };
      },
    },
  };

  mocks.admin = Object.assign(client, { auth });
  mocks.verifyOtp = async () => ({ error: state.verifyError ? { code: "otp_expired" } : null });

  function issue(expiresInMs = 15 * 60_000): string {
    const token = generateAccessToken();
    links.set(hashAccessToken(token), new Date(now + expiresInMs).toISOString());
    return token;
  }

  return { state, profiles, authUsers, issue };
}

let world: ReturnType<typeof createWorld>;

function open(token: string | null) {
  const url = new URL("http://localhost:3000/trilho/open");
  if (token !== null) url.searchParams.set("token", token);
  return GET(new NextRequest(url));
}

beforeEach(() => {
  world = createWorld();
});

afterEach(() => vi.restoreAllMocks());

describe("GET /trilho/open", () => {
  it("creates the student account once and redirects to the asset", async () => {
    const verify = vi.fn(async () => ({ error: null }));
    mocks.verifyOtp = verify;

    const res = await open(world.issue());
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`http://localhost:3000/assets/${ASSET_ID}`);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");

    expect(world.state.createUserCalls).toBe(1);
    expect(world.profiles).toEqual([
      expect.objectContaining({
        email: studentEmail("trilho", EXTERNAL_USER_ID),
        role: "creator",
        source: "trilho",
        external_user_id: EXTERNAL_USER_ID,
      }),
    ]);
    expect(world.profiles[0].email).toMatch(/@example\.com$/);
    expect(world.authUsers[0].app_metadata).toEqual({ source: "trilho" });
    expect(verify).toHaveBeenCalledWith({ type: "magiclink", token_hash: `hashed-${world.authUsers[0].id}` });
  });

  it("finds the existing account on later opens and never creates a second one", async () => {
    const token = world.issue();
    await open(token);
    const again = await open(token);
    const third = await open(world.issue());

    for (const res of [again, third]) expect(res.headers.get("location")).toBe(`http://localhost:3000/assets/${ASSET_ID}`);
    expect(world.state.createUserCalls).toBe(1);
    expect(world.state.profileInserts).toBe(1);
    expect(world.authUsers).toHaveLength(1);
    expect(world.profiles).toHaveLength(1);
  });

  it("recovers when the auth user exists but the profile does not", async () => {
    world.authUsers.push({ id: crypto.randomUUID(), email: studentEmail("trilho", EXTERNAL_USER_ID), app_metadata: {} });
    const res = await open(world.issue());
    expect(res.headers.get("location")).toBe(`http://localhost:3000/assets/${ASSET_ID}`);
    expect(world.authUsers).toHaveLength(1);
    expect(world.profiles).toEqual([expect.objectContaining({ id: world.authUsers[0].id, role: "creator" })]);
    expect(world.authUsers[0].app_metadata).toEqual({ source: "trilho" });
  });

  it("sends expired, unknown, malformed and missing tokens to the expired page", async () => {
    for (const token of [world.issue(-1000), generateAccessToken(), "not-a-token", null]) {
      const res = await open(token);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe("http://localhost:3000/trilho/expired");
    }
    expect(world.state.createUserCalls).toBe(0);
  });

  it("sends a cancelled review to the expired page", async () => {
    world.state.assetStatus = "archived";
    const res = await open(world.issue());
    expect(res.headers.get("location")).toBe("http://localhost:3000/trilho/expired");
    expect(world.state.createUserCalls).toBe(0);
  });

  it("sends a failed session start to the expired page, without logging the token", async () => {
    world.state.verifyError = true;
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const token = world.issue();
    const res = await open(token);
    expect(res.headers.get("location")).toBe("http://localhost:3000/trilho/expired");
    expect(errors.mock.calls.flat().map(String).join("\n")).not.toContain(token);
  });
});
