import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import Sidebar from "@/components/layout/sidebar";
import { isTrilhoStudent } from "@/lib/accounts/system-users";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile || profile.role === "unassigned") redirect("/pending");

  if (isTrilhoStudent(profile)) {
    // RLS returns only the student's own Trilho assets.
    const { data: studentAssets } = await supabase
      .from("assets")
      .select("id, name")
      .order("created_at", { ascending: false });

    return (
      <div className="flex h-full bg-app">
        <Sidebar user={profile} campaigns={[]} studentAssets={studentAssets ?? []} />
        <main className="flex-1 overflow-auto bg-app min-h-full">
          {children}
        </main>
      </div>
    );
  }

  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("id, name, status")
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(5);

  // Pending count for reviewer notification badge
  let pendingCount = 0;
  if (profile?.role === "reviewer" && profile?.reviewer_type) {
    const { data: steps } = await supabase
      .from("approval_steps")
      .select("approval_path_id, step_order")
      .eq("reviewer_type", profile.reviewer_type);

    const { data: instances } = await supabase
      .from("approval_instances")
      .select("asset_id, current_step, approval_path_id")
      .eq("status", "in_progress");

    pendingCount = (instances ?? []).filter((inst) =>
      (steps ?? []).some(
        (s) => s.approval_path_id === inst.approval_path_id && s.step_order === inst.current_step
      )
    ).length;
  }

  // Blocked count for marketing lead
  if (profile?.role === "marketing_lead") {
    const { count } = await supabase
      .from("assets")
      .select("id", { count: "exact", head: true })
      .in("status", ["in_review", "changes_requested"]);
    pendingCount = count ?? 0;
  }

  return (
    <div className="flex h-full bg-app">
      <Sidebar user={profile} campaigns={campaigns ?? []} pendingCount={pendingCount} />
      <main className="flex-1 overflow-auto bg-app min-h-full">
        {children}
      </main>
    </div>
  );
}
