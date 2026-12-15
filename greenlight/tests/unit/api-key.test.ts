import { describe, it, expect } from "vitest";
import { authenticateApiKey } from "@/lib/integration/api-key";

const env = { TRILHO_API_KEY: "test-key-fictional-0001" };

describe("authenticateApiKey", () => {
  it("accepts the Trilho key as a Bearer token", () => {
    expect(authenticateApiKey("Bearer test-key-fictional-0001", env)).toEqual({ system: "trilho" });
  });

  it("treats the Bearer scheme case-insensitively", () => {
    expect(authenticateApiKey("bearer test-key-fictional-0001", env)).toEqual({ system: "trilho" });
  });

  it("rejects a missing header", () => {
    expect(authenticateApiKey(null, env)).toBeNull();
    expect(authenticateApiKey("", env)).toBeNull();
  });

  it("rejects another scheme", () => {
    expect(authenticateApiKey("Basic test-key-fictional-0001", env)).toBeNull();
  });

  it("rejects a wrong key, including one of a different length or a prefix", () => {
    expect(authenticateApiKey("Bearer test-key-fictional-0002", env)).toBeNull();
    expect(authenticateApiKey("Bearer test-key", env)).toBeNull();
    expect(authenticateApiKey("Bearer test-key-fictional-0001-extra", env)).toBeNull();
    expect(authenticateApiKey("Bearer ", env)).toBeNull();
  });

  it("fails closed when TRILHO_API_KEY is not configured", () => {
    expect(authenticateApiKey("Bearer ", {})).toBeNull();
    expect(authenticateApiKey("Bearer anything", { TRILHO_API_KEY: "" })).toBeNull();
  });
});
