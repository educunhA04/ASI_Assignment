import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import NewAssetForm from "./new-asset-form";

export default async function NewAssetPage({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const { campaign: campaignId } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: campaignRows } = await supabase
    .from("campaigns")
    .select("*")
    .eq("status", "active")
    .order("name");

  const { data: pathRows } = await supabase
    .from("approval_paths")
    .select("*")
    .order("name");

  // Integration-owned campaigns / paths (system_key set) are not for marketing submissions.
  // select("*") keeps this page working before migration 0007 adds the column.
  type Row = { id: string; name: string; applies_when?: string | null; system_key?: string | null };
  const campaigns = ((campaignRows ?? []) as Row[])
    .filter((c) => !c.system_key)
    .map(({ id, name }) => ({ id, name }));
  const paths = ((pathRows ?? []) as Row[])
    .filter((p) => !p.system_key)
    .map(({ id, name, applies_when }) => ({ id, name, applies_when: applies_when ?? null }));

  return (
    <div className="px-8 py-8 max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-ink">Submit asset</h1>
        <p className="text-sm text-muted-c mt-1">Submit a new asset for review and approval.</p>
      </div>
      <NewAssetForm
        campaigns={campaigns}
        approvalPaths={paths}
        defaultCampaignId={campaignId}
        userId={user.id}
      />
    </div>
  );
}
