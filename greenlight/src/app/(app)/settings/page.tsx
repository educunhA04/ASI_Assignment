import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import SettingsForm from "./settings-form";
import type { AppRole } from "@/lib/accounts/roles";

export default async function SettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("users")
    .select("*")
    .eq("id", user.id)
    .single();

  if (!profile) redirect("/login");

  return (
    <div className="px-8 py-8 max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-ink">Account settings</h1>
        <p className="text-sm text-muted-c mt-1">Manage your name and password.</p>
      </div>
      <SettingsForm
        fullName={profile.full_name}
        email={user.email ?? ""}
        role={profile.role as AppRole}
      />
    </div>
  );
}
