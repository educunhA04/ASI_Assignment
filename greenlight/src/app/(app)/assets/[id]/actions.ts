"use server";

import { createClient } from "@/lib/supabase/server";
import { advanceApproval, assertReviewerCanDecide } from "@/lib/approval-engine";
import { revalidatePath } from "next/cache";

export async function approveStepAction(
  assetId: string, instanceId: string, _stepOrder: number,
  versionId: string, comment: string | null
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: profile } = await supabase.from("users").select("role, reviewer_type").eq("id", user.id).single();
  if (profile?.role !== "reviewer") return { error: "Only reviewers can approve steps" };

  const auth = await assertReviewerCanDecide(supabase, instanceId, profile.reviewer_type);
  if (!auth.ok) return { error: auth.reason };

  const result = await advanceApproval(supabase, assetId, instanceId, auth.currentStep, versionId, user.id, "approved", comment);
  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
  return result;
}

export async function requestChangesAction(
  assetId: string, instanceId: string, _stepOrder: number,
  versionId: string, comment: string
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: profile } = await supabase.from("users").select("role, reviewer_type").eq("id", user.id).single();
  if (profile?.role !== "reviewer") return { error: "Only reviewers can request changes" };

  const auth = await assertReviewerCanDecide(supabase, instanceId, profile.reviewer_type);
  if (!auth.ok) return { error: auth.reason };

  const result = await advanceApproval(supabase, assetId, instanceId, auth.currentStep, versionId, user.id, "changes_requested", comment);
  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
  return result;
}

export async function addCommentAction(versionId: string, body: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { error } = await supabase.from("comments").insert({ asset_version_id: versionId, author_id: user.id, body });
  if (error) return { error: error.message };

  revalidatePath("/assets/[id]", "page");
  return { success: true };
}

export async function uploadNewVersionAction(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const assetId = formData.get("assetId") as string;
  const file = formData.get("file") as File;
  if (!file?.size) return { error: "No file provided" };

  // Get current version number
  const { data: versions } = await supabase
    .from("asset_versions")
    .select("version_num")
    .eq("asset_id", assetId)
    .order("version_num", { ascending: false })
    .limit(1);

  const nextVersion = (versions?.[0]?.version_num ?? 0) + 1;

  // Upload file
  const ext = file.name.split(".").pop();
  const filePath = `${user.id}/${assetId}/${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage.from("assets").upload(filePath, file);
  if (uploadError) return { error: uploadError.message };

  const { data: { publicUrl } } = supabase.storage.from("assets").getPublicUrl(filePath);

  // Mark previous versions as not current
  await supabase.from("asset_versions").update({ is_current: false }).eq("asset_id", assetId);

  // Insert new version
  const { data: version } = await supabase.from("asset_versions").insert({
    asset_id: assetId, version_num: nextVersion, file_url: publicUrl,
    file_name: file.name, file_type: file.type, is_current: true, uploaded_by: user.id,
  }).select().single();

  // Reset asset status to in_review and re-route through approval
  await supabase.from("assets").update({ status: "in_review" }).eq("id", assetId);
  await supabase.from("approval_instances")
    .update({ status: "in_progress", current_step: 1 })
    .eq("asset_id", assetId);

  // Audit event
  await supabase.from("audit_events").insert({
    asset_id: assetId, asset_version_id: version?.id, actor_id: user.id,
    action: "new_version", metadata: { version_num: nextVersion, file_name: file.name },
  });

  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
  return { success: true };
}
