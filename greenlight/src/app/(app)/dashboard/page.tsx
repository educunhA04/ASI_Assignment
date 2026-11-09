import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DashboardClient from "./dashboard-client";

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("role, reviewer_type")
    .eq("id", user.id)
    .single();

  const role = profile?.role ?? "creator";

  let query = supabase
    .from("assets")
    .select(`*, campaign:campaigns(id, name, launch_date), approval_instance:approval_instances(id, current_step, status)`)
    .neq("status", "archived")
    .order("created_at", { ascending: false });

  // Reviewer: only assets where they are the active step
  if (role === "reviewer") {
    // Get approval instances where this reviewer's type matches the current step
    const { data: steps } = await supabase
      .from("approval_steps")
      .select("approval_path_id, step_order")
      .eq("reviewer_type", profile?.reviewer_type ?? "brand");

    const pathStepPairs = steps ?? [];

    // Find active instances at their step
    const { data: instances } = await supabase
      .from("approval_instances")
      .select("asset_id, current_step, approval_path_id")
      .eq("status", "in_progress");

    const relevantAssetIds = (instances ?? [])
      .filter((inst) =>
        pathStepPairs.some(
          (ps) => ps.approval_path_id === inst.approval_path_id && ps.step_order === inst.current_step
        )
      )
      .map((inst) => inst.asset_id);

    if (relevantAssetIds.length === 0) {
      return <DashboardClient assets={[]} role={role} />;
    }
    query = query.in("id", relevantAssetIds);
  }

  // Creator: only their own submitted assets
  if (role === "creator") {
    query = query.eq("submitted_by", user.id);
  }

  const { data: assets } = await query;
  return <DashboardClient assets={assets ?? []} role={role} />;
}
