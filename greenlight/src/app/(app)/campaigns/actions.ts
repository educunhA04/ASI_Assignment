"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function createCampaignAction(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role === "reviewer") return { error: "Reviewers cannot create campaigns" };

  const name = formData.get("name") as string;
  const description = formData.get("description") as string;
  const launch_date = formData.get("launch_date") as string;

  if (!name || !launch_date) return { error: "Name and launch date are required" };

  const { error } = await supabase.from("campaigns").insert({
    name,
    description: description || null,
    launch_date,
    created_by: user.id,
  });

  if (error) return { error: error.message };

  revalidatePath("/campaigns");
  revalidatePath("/dashboard");
  return { success: true };
}
