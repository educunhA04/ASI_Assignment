import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import StatusChip from "@/components/ui/status-chip";
import type { AssetStatus } from "@/types";

export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: campaign } = await supabase
    .from("campaigns")
    .select("*")
    .eq("id", id)
    .single();

  if (!campaign) notFound();

  const { data: assets } = await supabase
    .from("assets")
    .select("*, approval_instance:approval_instances(id, current_step, status)")
    .eq("campaign_id", id)
    .order("created_at", { ascending: false });

  const all = assets ?? [];

  return (
    <div className="px-8 py-8 max-w-5xl mx-auto">
      <div className="mb-8">
        <div className="flex items-center gap-2 text-sm text-gray-400 mb-3">
          <Link href="/campaigns" className="hover:text-gray-600">Campaigns</Link>
          <span>/</span>
          <span className="text-gray-900">{campaign.name}</span>
        </div>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{campaign.name}</h1>
            {campaign.description && <p className="text-sm text-gray-500 mt-1">{campaign.description}</p>}
            <p className="text-xs text-gray-400 mt-2">
              Launch: {new Date(campaign.launch_date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          </div>
          <Link
            href={`/assets/new?campaign=${id}`}
            className="text-sm font-medium text-white bg-red-600 hover:bg-red-700 px-4 py-2 rounded-lg transition-colors"
          >
            + Submit asset
          </Link>
        </div>
      </div>

      {all.length === 0 ? (
        <div className="border border-gray-200 rounded-xl p-16 text-center">
          <p className="text-sm text-gray-400 mb-3">No assets in this campaign.</p>
          <Link href={`/assets/new?campaign=${id}`} className="text-sm font-medium text-red-600 hover:underline">
            Submit the first asset →
          </Link>
        </div>
      ) : (
        <div className="border border-gray-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                {["Asset", "Channel", "Stage", "Status"].map((h) => (
                  <th key={h} className="text-left px-5 py-3 text-xs font-medium text-gray-400 uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {all.map((asset) => (
                <tr key={asset.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3.5">
                    <Link href={`/assets/${asset.id}`} className="font-medium text-gray-900 hover:underline">{asset.name}</Link>
                  </td>
                  <td className="px-5 py-3.5 text-gray-500 capitalize">{asset.channel}</td>
                  <td className="px-5 py-3.5">
                    {asset.approval_instance ? (
                      <span className="text-xs text-gray-500">Step {asset.approval_instance.current_step}</span>
                    ) : <span className="text-xs text-gray-300">—</span>}
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusChip status={asset.status as AssetStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
