import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResolvedAccessLink } from "@/types/trilho";
import { IntegrationError, toIntegrationError } from "./errors";

export const STUDENT_SOURCE = "trilho";

// Deterministic and fictional: the same student always maps to the same auth user,
// so even two concurrent first opens cannot create two accounts.
export function studentEmail(clientSystem: string, externalUserId: string): string {
  const digest = createHash("sha256").update(`${clientSystem}:${externalUserId}`, "utf8").digest("hex");
  return `trilho-student-${digest.slice(0, 32)}@example.com`;
}

interface ProfileRow {
  id: string;
  email: string;
}

async function findStudentProfile(admin: SupabaseClient, link: ResolvedAccessLink): Promise<ProfileRow | null> {
  const { data, error } = await admin
    .from("users")
    .select("id, email")
    .eq("source", link.clientSystem)
    .eq("external_user_id", link.externalUserId)
    .maybeSingle();
  if (error) throw toIntegrationError(error, "read student profile");
  return (data as ProfileRow | null) ?? null;
}

// Returns the student's user id and a one-time hashed token for verifyOtp.
// No password is set and no email is sent: generateLink only returns the link.
export async function prepareStudentSession(
  admin: SupabaseClient,
  link: ResolvedAccessLink
): Promise<{ userId: string; hashedToken: string; created: boolean }> {
  const existing = await findStudentProfile(admin, link);
  const email = existing?.email ?? studentEmail(link.clientSystem, link.externalUserId);

  if (!existing) {
    const { error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      app_metadata: { source: STUDENT_SOURCE },
      user_metadata: { full_name: link.displayName },
    });
    // A previous open may have created the auth user and died before the profile insert.
    if (error && error.code !== "email_exists") {
      throw new IntegrationError("internal", `create student auth user: ${error.code ?? "no code"}`);
    }
  }

  const { data, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const user = data?.user;
  const hashedToken = data?.properties?.hashed_token;
  if (linkError || !user || !hashedToken) {
    throw new IntegrationError("internal", `generate student link: ${linkError?.code ?? "no data"}`);
  }

  // The middleware recognises students by app_metadata (not user-editable).
  if (user.app_metadata?.source !== STUDENT_SOURCE) {
    const { error } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, source: STUDENT_SOURCE },
    });
    if (error) throw new IntegrationError("internal", `mark student auth user: ${error.code ?? "no code"}`);
  }

  if (!existing) {
    const { error } = await admin.from("users").insert({
      id: user.id,
      full_name: link.displayName,
      email,
      role: "creator",
      source: link.clientSystem,
      external_user_id: link.externalUserId,
    });
    if (error && error.code !== "23505") throw toIntegrationError(error, "create student profile");
  }

  return { userId: user.id, hashedToken, created: !existing };
}
