"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function createApprovalPathAction(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const name = formData.get("name") as string;
  const description = formData.get("description") as string;
  const applies_when = formData.get("applies_when") as string;
  const steps = JSON.parse(formData.get("steps") as string) as { reviewer_type: string; sla_hours: number }[];

  if (!name) return { error: "Name is required" };
  if (steps.length === 0) return { error: "At least one step is required" };

  const { data: path, error: pathError } = await supabase
    .from("approval_paths")
    .insert({ name, description: description || null, applies_when: applies_when || null, created_by: user.id })
    .select()
    .single();

  if (pathError) return { error: pathError.message };

  const stepsToInsert = steps.map((s, i) => ({
    approval_path_id: path.id,
    step_order: i + 1,
    reviewer_type: s.reviewer_type,
    sla_hours: s.sla_hours,
  }));

  const { error: stepsError } = await supabase.from("approval_steps").insert(stepsToInsert);
  if (stepsError) return { error: stepsError.message };

  revalidatePath("/approval-paths");
  return { success: true };
}
