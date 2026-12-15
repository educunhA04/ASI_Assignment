import { createClient } from "@/lib/supabase/server";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import StatusChip from "@/components/ui/status-chip";
import AssetActions from "./asset-actions";
import ReviewerFeedback from "./reviewer-feedback";
import { loadReviewerFeedback } from "@/lib/integration/reviewer-feedback";
import { isTrilhoStudent } from "@/lib/accounts/system-users";
import { reviewerTypeLabel } from "@/lib/accounts/roles";
import { studentUploadMode } from "@/lib/approval-engine";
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
    .select(`*, path:approval_paths(id, name, system_key, steps:approval_steps(*))`)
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

  const reviewerFeedback = await loadReviewerFeedback(supabase, {
    instanceId: instance?.id ?? null,
    pathSystemKey: instance?.path?.system_key,
    steps,
  });

  const currentStepType = steps.find(
    (s: { step_order: number; reviewer_type: string }) => s.step_order === instance?.current_step
  )?.reviewer_type;

  const isStudent = isTrilhoStudent(profile);
  const studentMode = isStudent ? studentUploadMode(asset.status as AssetStatus, (versions ?? []).length) : null;

  const isCurrentReviewer =
    profile?.role === "reviewer" &&
    instance?.status === "in_progress" &&
    asset.status === "in_review" &&
    profile?.reviewer_type === currentStepType;

  return (
    <div className="flex h-full">
      {/* Main content */}
      <div className="flex-1 overflow-auto px-8 py-8">
        {/* Breadcrumb */}
        {!isStudent && (
          <div className="flex items-center gap-2 text-sm text-muted-c mb-6">
            <Link href="/campaigns" className="hover:text-ink">Campaigns</Link>
            <span>/</span>
            <Link href={`/campaigns/${asset.campaign?.id}`} className="hover:text-ink">{asset.campaign?.name}</Link>
            <span>/</span>
            <span className="text-ink">{asset.name}</span>
          </div>
        )}

        {/* Asset header */}
        <div className="flex items-start gap-3 mb-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              {!isStudent && (
                <>
                  <span className="text-xs bg-surface-2 text-muted-c px-2 py-0.5 rounded">{asset.campaign?.name}</span>
                  <span className="text-xs bg-surface-2 text-muted-c px-2 py-0.5 rounded capitalize">{asset.channel}</span>
                </>
              )}
              <StatusChip status={asset.status as AssetStatus} />
            </div>
            <h1 className="text-xl font-bold text-ink">{asset.name}</h1>
            {asset.launch_date && (
              <p className="text-xs text-muted-c mt-1">
                {isStudent ? "Deadline" : "Launch"}: {new Date(asset.launch_date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
              </p>
            )}
          </div>
        </div>

        {/* File preview */}
        {currentVersion && (
          <div className="border border-app rounded-xl overflow-hidden mb-6">
            <div className="bg-surface-2 px-4 py-2.5 border-b border-app flex items-center justify-between">
              <span className="text-xs text-muted-c font-medium">{currentVersion.file_name}</span>
              <a href={currentVersion.file_url} target="_blank" rel="noopener noreferrer" className="text-xs text-[var(--accent)] hover:underline">Open original</a>
            </div>
            <div className="p-4 min-h-48 flex items-center justify-center bg-surface-2">
              {currentVersion.file_type?.startsWith("image/") ? (
                <img src={currentVersion.file_url} alt={asset.name} className="max-h-96 max-w-full rounded object-contain" />
              ) : currentVersion.file_type === "application/pdf" ? (
                <iframe src={currentVersion.file_url} className="w-full h-96 rounded" title={asset.name} />
              ) : (
                <div className="text-center">
                  <p className="text-sm text-muted-c">{currentVersion.file_name}</p>
                  <a href={currentVersion.file_url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-medium text-[var(--accent)] hover:underline">Download file</a>
                </div>
              )}
            </div>
          </div>
        )}

        <ReviewerFeedback items={reviewerFeedback} />

        {/* Comments */}
        <div>
          {currentVersion && (
            <h3 className="text-sm font-semibold text-ink mb-3">
              Comments on v{currentVersion.version_num} ({(comments ?? []).length})
            </h3>
          )}
          <div className="space-y-3 mb-4">
            {(comments ?? []).length === 0 && (
              <p className="text-xs text-muted-c">No comments yet.</p>
            )}
            {(comments ?? []).map((c) => (
              <div key={c.id} className="flex gap-3">
                <div className="w-7 h-7 rounded-full bg-surface-2 flex items-center justify-center shrink-0">
                  <span className="text-xs font-medium text-muted-c">{c.author?.full_name?.[0]}</span>
                </div>
                <div className="flex-1">
                  <p className="text-xs font-medium text-ink">{c.author?.full_name}</p>
                  <p className="text-sm text-ink-soft mt-0.5">{c.body}</p>
                  <p className="text-xs text-muted-c mt-1">{new Date(c.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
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
            studentMode={studentMode}
          />
        </div>
      </div>

      {/* Right panel */}
      <div className="w-72 shrink-0 border-l border-app overflow-auto px-5 py-8">
        {/* Versions */}
        <div className="mb-6">
          <h3 className="text-xs font-medium text-muted-c uppercase tracking-wider mb-3">Version</h3>
          <div className="flex flex-wrap gap-2">
            {(versions ?? []).map((v) => (
              <div
                key={v.id}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                  v.is_current
                    ? "bg-gray-900 text-white border-[var(--ink)]"
                    : "bg-surface text-muted-c border-app"
                }`}
              >
                v{v.version_num}
                <span className="text-muted-c ml-1 font-normal">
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
              <h3 className="text-xs font-medium text-muted-c uppercase tracking-wider">Approval path</h3>
              <span className="text-xs text-muted-c">{instance.path?.name}</span>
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
                      isCurrent ? "border-2 border-[var(--ink)] text-ink" :
                      "border-2 border-app text-muted-c"
                    }`}>
                      {isPast ? "✓" : isRejected ? "✗" : step.step_order}
                    </div>
                    <div>
                      <p className={`text-xs font-medium ${isCurrent ? "text-ink" : "text-muted-c"}`}>
                        {reviewerTypeLabel(step.reviewer_type)}
                      </p>
                      <p className="text-xs text-muted-c">
                        {isPast ? "Approved" : isRejected ? "Changes requested" : isCurrent ? "In Review" : "Pending"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!isStudent && (
          <Link href={`/audit-trail?asset=${id}`} className="text-xs text-[var(--accent)] hover:underline">
            View audit trail →
          </Link>
        )}
      </div>
    </div>
  );
}
