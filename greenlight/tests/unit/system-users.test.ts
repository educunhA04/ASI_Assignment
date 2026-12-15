import { describe, it, expect } from "vitest";
import { TRILHO_SYSTEM_USER_ID, isTrilhoStudent, visibleMembers } from "@/lib/accounts/system-users";

describe("visibleMembers", () => {
  it("hides the Trilho system user and only it", () => {
    const members = [
      { id: "aaaaaaaa-0000-0000-0000-000000000001", full_name: "Jane Morales" },
      { id: TRILHO_SYSTEM_USER_ID, full_name: "Trilho integration (system)" },
      { id: "c0ffee00-0000-4000-8000-000000000001", full_name: "Student A (fictional)" },
    ];
    expect(visibleMembers(members).map((m) => m.full_name)).toEqual(["Jane Morales", "Student A (fictional)"]);
  });
});

describe("isTrilhoStudent", () => {
  it("is true only for accounts marked with source = trilho", () => {
    expect(isTrilhoStudent({ source: "trilho" })).toBe(true);
    expect(isTrilhoStudent({ source: null })).toBe(false);
    expect(isTrilhoStudent({})).toBe(false);
    expect(isTrilhoStudent(null)).toBe(false);
  });
});
