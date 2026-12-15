import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { middleware, isPublicApiPath, isPublicTrilhoPath, studentRedirectPath } from "@/middleware";

const session = vi.hoisted(() => ({
  user: null as null | { id: string; app_metadata: Record<string, unknown> },
  latestAssetId: null as string | null,
  assetQueries: 0,
}));

const { createServerClient } = vi.hoisted(() => ({
  createServerClient: vi.fn(() => {
    const builder = {
      select: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => {
        session.assetQueries += 1;
        return { data: session.latestAssetId ? { id: session.latestAssetId } : null, error: null };
      },
    };
    return {
      auth: { getUser: async () => ({ data: { user: session.user } }) },
      from: () => builder,
    };
  }),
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

describe("isPublicTrilhoPath", () => {
  it("matches only the access-link landing and the expired page", () => {
    expect(isPublicTrilhoPath("/trilho/open")).toBe(true);
    expect(isPublicTrilhoPath("/trilho/expired")).toBe(true);
    expect(isPublicTrilhoPath("/trilho")).toBe(false);
    expect(isPublicTrilhoPath("/trilho/")).toBe(false);
    expect(isPublicTrilhoPath("/trilho/open/x")).toBe(false);
    expect(isPublicTrilhoPath("/trilho/other")).toBe(false);
    expect(isPublicTrilhoPath("/trilhox")).toBe(false);
  });
});

describe("studentRedirectPath", () => {
  it("allows only an asset detail page", () => {
    expect(studentRedirectPath("/assets/a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a")).toBe("allow");
    for (const path of ["/assets", "/assets/new", "/assets/a5e7c1d2/edit", "/dashboard", "/", "/settings"]) {
      expect(studentRedirectPath(path)).toBe("redirect");
    }
  });
});

describe("middleware", () => {
  beforeEach(() => {
    createServerClient.mockClear();
    session.user = null;
    session.latestAssetId = null;
    session.assetQueries = 0;
  });

  it("lets /trilho/open and /trilho/expired through without a session and without touching Supabase", async () => {
    for (const path of ["/trilho/open?token=abc", "/trilho/expired"]) {
      const res = await middleware(request(path));
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it("still protects other /trilho paths", async () => {
    for (const path of ["/trilho", "/trilho/other", "/trilhox", "/trilho/open/extra"]) {
      const res = await middleware(request(path));
      expect(res.headers.get("location")).toBe("http://localhost:3000/login");
    }
  });

  it("redirects a Trilho student from every other (app) route to their latest asset", async () => {
    session.user = { id: "student-1", app_metadata: { source: "trilho" } };
    session.latestAssetId = "a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a";
    for (const path of [
      "/dashboard", "/campaigns", "/campaigns/abc", "/audit-trail", "/team",
      "/approval-paths", "/settings", "/assets", "/assets/new", "/", "/login",
    ]) {
      const res = await middleware(request(path));
      expect(res.headers.get("location")).toBe(`http://localhost:3000/assets/${session.latestAssetId}`);
    }
  });

  it("lets a Trilho student open an asset page", async () => {
    session.user = { id: "student-1", app_metadata: { source: "trilho" } };
    const res = await middleware(request("/assets/a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a"));
    expect(res.headers.get("location")).toBeNull();
    expect(session.assetQueries).toBe(0);
  });

  it("sends a Trilho student with no asset to the expired page", async () => {
    session.user = { id: "student-1", app_metadata: { source: "trilho" } };
    const res = await middleware(request("/dashboard"));
    expect(res.headers.get("location")).toBe("http://localhost:3000/trilho/expired");
  });

  it("does not redirect other signed-in users and adds no query for them", async () => {
    session.user = { id: "creator-1", app_metadata: { provider: "email" } };
    for (const path of ["/dashboard", "/campaigns", "/assets/new"]) {
      const res = await middleware(request(path));
      expect(res.headers.get("location")).toBeNull();
    }
    expect(session.assetQueries).toBe(0);
  });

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
