import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import NewAssetForm from "./new-asset-form";

export default async function NewAssetPage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const { campaign: campaignId } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("id, name")
    .eq("status", "active")
    .order("name");

  const { data: paths } = await supabase
    .from("approval_paths")
    .select("id, name, applies_when")
    .order("name");

  return (
    <div className="px-8 py-8 max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Submit asset</h1>
        <p className="text-sm text-gray-500 mt-1">Submit a new asset for review and approval.</p>
      </div>
      <NewAssetForm
        campaigns={campaigns ?? []}
        approvalPaths={paths ?? []}
        defaultCampaignId={campaignId}
        userId={user.id}
      />
    </div>
  );
}
