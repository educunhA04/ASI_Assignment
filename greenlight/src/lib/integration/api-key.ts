import { createHash, timingSafeEqual } from "node:crypto";
import type { ClientSystem } from "@/types/trilho";

type Env = Record<string, string | undefined>;

// One API key per calling system; add a row here when a new system is onboarded.
const SYSTEM_KEYS: { system: ClientSystem; envVar: string }[] = [{ system: "trilho", envVar: "TRILHO_API_KEY" }];

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

// Hashing first gives equal-length buffers, so timingSafeEqual never leaks the key length.
function constantTimeEquals(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

export function authenticateApiKey(
  authorization: string | null,
  env: Env = process.env
): { system: ClientSystem } | null {
  const match = /^Bearer\s+(.+)$/i.exec(authorization?.trim() ?? "");
  const presented = match?.[1].trim() ?? "";

  let found: ClientSystem | null = null;
  for (const { system, envVar } of SYSTEM_KEYS) {
    const expected = env[envVar];
    if (!expected) continue;
    // Compare against every configured key without short-circuiting.
    if (constantTimeEquals(presented, expected) && presented.length > 0) found = system;
  }
  return found ? { system: found } : null;
}
