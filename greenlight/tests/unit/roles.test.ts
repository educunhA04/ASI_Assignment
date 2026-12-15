import { describe, it, expect } from "vitest";
import {
  isAdmin,
  needsReviewerType,
  describeInvite,
  buildInviteUrl,
  reviewerTypeLabel,
  ASSIGNABLE_ROLES,
} from "@/lib/accounts/roles";

describe("reviewerTypeLabel (asset page step names)", () => {
  it("shows the Trilho steps as Peer, Career Service and Mentor", () => {
    expect(reviewerTypeLabel("peer")).toBe("Peer");
    expect(reviewerTypeLabel("career_service")).toBe("Career Service");
    expect(reviewerTypeLabel("mentor")).toBe("Mentor");
  });

  it("keeps the marketing steps and title-cases unknown types", () => {
    expect(reviewerTypeLabel("brand")).toBe("Brand");
    expect(reviewerTypeLabel("legal")).toBe("Legal");
    expect(reviewerTypeLabel("some_new_type")).toBe("Some New Type");
  });
});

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
