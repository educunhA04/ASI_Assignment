import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/accounts/roles";
import { visibleMembers } from "@/lib/accounts/system-users";
import type { AppRole, ReviewerType } from "@/lib/accounts/roles";
import TeamClient from "./team-client";

interface Member {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  reviewer_type: ReviewerType | null;
}

interface Invite {
  id: string;
  role: AppRole | null;
  reviewer_type: ReviewerType | null;
  label: string | null;
  created_at: string;
  revoked: boolean;
}

export default async function TeamPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .single();

  if (!isAdmin(profile?.role as AppRole | null)) {
    redirect("/dashboard");
  }

  const { data: members } = await supabase.rpc("list_members");
  const { data: invites } = await supabase
    .from("invites")
    .select("*")
    .eq("revoked", false)
    .order("created_at", { ascending: false });

  return (
    <div className="px-8 py-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-ink">Team</h1>
        <p className="text-sm text-muted-c mt-1">Manage member roles and invite new people.</p>
      </div>
      <TeamClient
        members={visibleMembers((members ?? []) as Member[])}
        invites={(invites ?? []) as Invite[]}
      />
    </div>
  );
}
