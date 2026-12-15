import type { UserSource } from "@/types";

// The non-login user that owns Trilho integration rows (migration 0007, D2).
export const TRILHO_SYSTEM_USER_ID = "99999999-0000-0000-0000-000000000001";

const SYSTEM_USER_IDS = new Set([TRILHO_SYSTEM_USER_ID]);

export function visibleMembers<T extends { id: string }>(members: T[]): T[] {
  return members.filter((m) => !SYSTEM_USER_IDS.has(m.id));
}

export function isTrilhoStudent(profile: { source?: UserSource | null } | null | undefined): boolean {
  return profile?.source === "trilho";
}
