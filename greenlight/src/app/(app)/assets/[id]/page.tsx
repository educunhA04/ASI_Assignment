import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import StatusChip from "@/components/ui/status-chip";
import AssetActions from "./asset-actions";
import type { AssetStatus } from "@/types";

export default async function AssetReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("users").select("*").eq("id", user.id).single();

  const { data: asset } = await supabase
    .from("assets")
    .select(`
      *,
      campaign:campaigns(id, name),
      submitted_by_user:users!assets_submitted_by_fkey(id, full_name)
    `)
    .eq("id", id)
    .single();

  if (!asset) notFound();

  const { data: versions } = await supabase
    .from("asset_versions")
    .select("*, uploader:users!asset_versions_uploaded_by_fkey(full_name)")
    .eq("asset_id", id)
    .order("version_num", { ascending: false });

  const currentVersion = (versions ?? []).find((v) => v.is_current) ?? versions?.[0];

  const { data: instance } = await supabase
    .from("approval_instances")
    .select(`*, path:approval_paths(id, name, steps:approval_steps(*))`)
    .eq("asset_id", id)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: decisions } = await supabase
    .from("step_decisions")
    .select("*, reviewer:users!step_decisions_reviewer_id_fkey(full_name, role, reviewer_type)")
    .eq("approval_instance_id", instance?.id ?? "")
    .order("decided_at", { ascending: false });

  const { data: comments } = await supabase
    .from("comments")
    .select("*, author:users!comments_author_id_fkey(full_name)")
    .eq("asset_version_id", currentVersion?.id ?? "")
    .order("created_at", { ascending: true });

  const steps = (instance?.path?.steps ?? []).sort(
    (a: { step_order: number }, b: { step_order: number }) => a.step_order - b.step_order
  );

  const isCurrentReviewer =
    profile?.role === "reviewer" &&
    instance?.status === "in_progress" &&
    asset.status === "in_review";

  return (
    <div className="flex h-full">
      {/* Main content */}
      <div className="flex-1 overflow-auto px-8 py-8">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-gray-400 mb-6">
          <Link href="/campaigns" className="hover:text-gray-600">Campaigns</Link>
          <span>/</span>
          <Link href={`/campaigns/${asset.campaign?.id}`} className="hover:text-gray-600">{asset.campaign?.name}</Link>
          <span>/</span>
          <span className="text-gray-900">{asset.name}</span>
        </div>

        {/* Asset header */}
        <div className="flex items-start gap-3 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{asset.campaign?.name}</span>
              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded capitalize">{asset.channel}</span>
              <StatusChip status={asset.status as AssetStatus} />
            </div>
            <h1 className="text-xl font-bold text-gray-900">{asset.name}</h1>
            {asset.launch_date && (
              <p className="text-xs text-gray-400 mt-1">
                Launch: {new Date(asset.launch_date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
              </p>
            )}
          </div>
        </div>

        {/* File preview */}
        {currentVersion && (
          <div className="border border-gray-200 rounded-xl overflow-hidden mb-6">
            <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-200 flex items-center justify-between">
              <span className="text-xs text-gray-500 font-medium">{currentVersion.file_name}</span>
              <a href={currentVersion.file_url} target="_blank" rel="noopener noreferrer" className="text-xs text-red-600 hover:underline">Open original</a>
            </div>
            <div className="p-4 min-h-48 flex items-center justify-center bg-gray-50">
              {currentVersion.file_type?.startsWith("image/") ? (
                <img src={currentVersion.file_url} alt={asset.name} className="max-h-96 max-w-full rounded object-contain" />
              ) : currentVersion.file_type === "application/pdf" ? (
                <iframe src={currentVersion.file_url} className="w-full h-96 rounded" title={asset.name} />
              ) : (
                <div className="text-center">
                  <p className="text-sm text-gray-500">{currentVersion.file_name}</p>
                  <a href={currentVersion.file_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-medium text-red-600 hover:underline">Download file</a>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Comments */}
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-3">
            Comments on v{currentVersion?.version_num} ({(comments ?? []).length})
          </h3>
          <div className="space-y-3 mb-4">
            {(comments ?? []).length === 0 && (
              <p className="text-xs text-gray-400">No comments yet.</p>
            )}
            {(comments ?? []).map((c) => (
              <div key={c.id} className="flex gap-3">
                <div className="w-7 h-7 rounded-full bg-gray-200 flex items-center justify-center shrink-0">
                  <span className="text-xs font-medium text-gray-600">{c.author?.full_name?.[0]}</span>
                </div>
                <div className="flex-1">
                  <p className="text-xs font-medium text-gray-900">{c.author?.full_name}</p>
                  <p className="text-sm text-gray-700 mt-0.5">{c.body}</p>
                  <p className="text-xs text-gray-400 mt-1">{new Date(c.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                </div>
              </div>
            ))}
          </div>
          <AssetActions
            assetId={id}
            instanceId={instance?.id ?? null}
            currentStep={instance?.current_step ?? null}
            currentVersionId={currentVersion?.id ?? null}
            isCurrentReviewer={isCurrentReviewer}
            assetStatus={asset.status as AssetStatus}
            submittedBy={asset.submitted_by}
            userId={user.id}
          />
        </div>
      </div>

      {/* Right panel */}
      <div className="w-72 shrink-0 border-l border-gray-200 overflow-auto px-5 py-8">
        {/* Versions */}
        <div className="mb-6">
          <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider mb-3">Version</h3>
          <div className="flex flex-wrap gap-2">
            {(versions ?? []).map((v) => (
              <div
                key={v.id}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                  v.is_current
                    ? "bg-gray-900 text-white border-gray-900"
                    : "bg-white text-gray-500 border-gray-200"
                }`}
              >
                v{v.version_num}
                <span className="text-gray-400 ml-1 font-normal">
                  {v.is_current ? "" : new Date(v.uploaded_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Approval path */}
        {instance && steps.length > 0 && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider">Approval path</h3>
              <span className="text-xs text-gray-400">{instance.path?.name}</span>
            </div>
            <div className="space-y-3">
              {steps.map((step: { step_order: number; reviewer_type: string }) => {
                const decision = (decisions ?? []).find(
                  (d) => d.step_order === step.step_order
                );
                const isCurrent = instance.current_step === step.step_order && instance.status === "in_progress";
                const isPast = decision?.decision === "approved";
                const isRejected = decision?.decision === "changes_requested";

                return (
                  <div key={step.step_order} className="flex items-center gap-3">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                      isPast ? "bg-green-500 text-white" :
                      isRejected ? "bg-red-500 text-white" :
                      isCurrent ? "border-2 border-gray-900 text-gray-900" :
                      "border-2 border-gray-200 text-gray-300"
                    }`}>
                      {isPast ? "✓" : isRejected ? "✗" : step.step_order}
                    </div>
                    <div>
                      <p className={`text-xs font-medium capitalize ${isCurrent ? "text-gray-900" : "text-gray-500"}`}>
                        {step.reviewer_type}
                      </p>
                      <p className="text-xs text-gray-400">
                        {isPast ? "Approved" : isRejected ? "Changes requested" : isCurrent ? "In Review" : "Pending"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Link to audit trail */}
        <Link href={`/audit-trail?asset=${id}`} className="text-xs text-red-600 hover:underline">
          View audit trail →
        </Link>
      </div>
    </div>
  );
}
