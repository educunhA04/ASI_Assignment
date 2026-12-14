import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { middleware, isPublicApiPath } from "@/middleware";

const { createServerClient } = vi.hoisted(() => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  })),
}));

vi.mock("@supabase/ssr", () => ({ createServerClient }));

function request(path: string, method = "GET") {
  return new NextRequest(new URL(path, "http://localhost:3000"), { method });
}

describe("isPublicApiPath", () => {
  it("matches only /api/v1 and below", () => {
    expect(isPublicApiPath("/api/v1")).toBe(true);
    expect(isPublicApiPath("/api/v1/review-requests")).toBe(true);
    expect(isPublicApiPath("/api/v1/review-requests/abc")).toBe(true);
    expect(isPublicApiPath("/api/v10/review-requests")).toBe(false);
    expect(isPublicApiPath("/api/v1-internal")).toBe(false);
    expect(isPublicApiPath("/api/other")).toBe(false);
    expect(isPublicApiPath("/dashboard")).toBe(false);
  });
});

describe("middleware", () => {
  beforeEach(() => createServerClient.mockClear());

  it("lets /api/v1/* through without a session and without touching Supabase", async () => {
    const res = await middleware(request("/api/v1/review-requests", "POST"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it("still redirects other paths to /login without a session", async () => {
    for (const path of ["/dashboard", "/api/v10/review-requests", "/api/other", "/audit-trail"]) {
      const res = await middleware(request(path));
      expect(res.headers.get("location")).toBe("http://localhost:3000/login");
    }
  });
});
