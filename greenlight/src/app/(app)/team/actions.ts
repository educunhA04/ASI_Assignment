"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function assignRoleAction(
  userId: string,
  role: string,
  reviewerType: string | null
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { error } = await supabase.rpc("assign_role", {
    p_user: userId,
    p_role: role,
    p_reviewer_type: reviewerType,
  });

  if (error) return { error: error.message };

  revalidatePath("/team");
  return {};
}

export async function createInviteAction(
  role: string | null,
  reviewerType: string | null,
  label: string | null
): Promise<{ error?: string; id?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data, error } = await supabase
    .from("invites")
    .insert({
      role,
      reviewer_type: reviewerType,
      label,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  revalidatePath("/team");
  return { id: data.id };
}

export async function revokeInviteAction(id: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { error } = await supabase
    .from("invites")
    .update({ revoked: true })
    .eq("id", id);

  if (error) return { error: error.message };

  revalidatePath("/team");
  return {};
}
