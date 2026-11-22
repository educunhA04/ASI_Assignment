import { describe, it, expect } from "vitest";
import { isAdmin, needsReviewerType, describeInvite, buildInviteUrl, ASSIGNABLE_ROLES } from "@/lib/accounts/roles";

describe("isAdmin", () => {
  it("only for marketing_lead", () => {
    expect(isAdmin("marketing_lead")).toBe(true);
    expect(isAdmin("creator")).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });
});

describe("needsReviewerType", () => {
  it("only for reviewer", () => {
    expect(needsReviewerType("reviewer")).toBe(true);
    expect(needsReviewerType("marketing_lead")).toBe(false);
  });
});

describe("describeInvite", () => {
  it("wording", () => {
    expect(describeInvite(null, null)).toBe("Role assigned later by an admin");
    expect(describeInvite("reviewer", "brand")).toBe("Reviewer · Brand");
    expect(describeInvite("creator", null)).toBe("Creator");
  });
});

describe("buildInviteUrl", () => {
  it("joins origin and token", () => {
    expect(buildInviteUrl("https://x.app", "abc")).toBe("https://x.app/join/abc");
  });
});

describe("ASSIGNABLE_ROLES", () => {
  it("excludes unassigned", () => {
    expect(ASSIGNABLE_ROLES).not.toContain("unassigned");
  });
});
