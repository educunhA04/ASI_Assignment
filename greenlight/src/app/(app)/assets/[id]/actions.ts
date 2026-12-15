"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  advanceApproval,
  assertReviewerCanDecide,
  newVersionInstanceUpdate,
  routeAssetOnOwnPath,
  studentUploadMode,
} from "@/lib/approval-engine";
import { isTrilhoStudent } from "@/lib/accounts/system-users";
import { emitTrilhoEvent, eventTypeForDecision } from "@/lib/integration/webhooks";
import type { AssetStatus } from "@/types";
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
  await emitDecisionEvent(supabase, assetId, result.status);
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
  await emitDecisionEvent(supabase, assetId, result.status);
  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
  return result;
}

// No-op for marketing assets: record_trilho_event returns null for them.
async function emitDecisionEvent(supabase: SupabaseClient, assetId: string, status: string) {
  const type = eventTypeForDecision(status);
  if (type) await emitTrilhoEvent(supabase, assetId, type);
}

export async function addCommentAction(versionId: string, body: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: profile } = await supabase.from("users").select("source").eq("id", user.id).single();
  if (isTrilhoStudent(profile)) return { error: "Comments are read-only for students" };

  const { error } = await supabase.from("comments").insert({ asset_version_id: versionId, author_id: user.id, body });
  if (error) return { error: error.message };

  revalidatePath("/assets/[id]", "page");
  return { success: true };
}

export async function uploadNewVersionAction(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: profile } = await supabase.from("users").select("source").eq("id", user.id).single();
  if (isTrilhoStudent(profile)) return uploadDocumentAction(formData);

  const assetId = formData.get("assetId") as string;
  const file = formData.get("file") as File;
  if (!file?.size) return { error: "No file provided" };

  return storeNewVersion(supabase, user, assetId, file);
}

// Trilho students: version 1 starts the review on the asset's own Trilho path;
// later versions only after changes were requested; approved is read-only.
export async function uploadDocumentAction(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: profile } = await supabase.from("users").select("source").eq("id", user.id).single();
  if (!isTrilhoStudent(profile)) return { error: "Only Trilho students upload documents here" };

  const assetId = formData.get("assetId") as string;
  const file = formData.get("file") as File;
  if (!file?.size) return { error: "No file provided" };

  // RLS returns the asset only if it is this student's own.
  const { data: asset } = await supabase.from("assets").select("status").eq("id", assetId).single();
  if (!asset) return { error: "Document not found" };
  const { count } = await supabase
    .from("asset_versions")
    .select("id", { count: "exact", head: true })
    .eq("asset_id", assetId);

  const mode = studentUploadMode(asset.status as AssetStatus, count ?? 0);
  if (mode === "read_only") return { error: "This document cannot be changed now" };
  if (mode === "next") return storeNewVersion(supabase, user, assetId, file);

  const filePath = `${user.id}/${assetId}/${Date.now()}.${file.name.split(".").pop()}`;
  const { error: uploadError } = await supabase.storage.from("assets").upload(filePath, file);
  if (uploadError) return { error: uploadError.message };
  const { data: { publicUrl } } = supabase.storage.from("assets").getPublicUrl(filePath);

  const { data: version, error: versionError } = await supabase.from("asset_versions").insert({
    asset_id: assetId, version_num: 1, file_url: publicUrl,
    file_name: file.name, file_type: file.type, is_current: true, uploaded_by: user.id,
  }).select().single();
  if (versionError) return { error: versionError.message };

  await supabase.from("audit_events").insert({
    asset_id: assetId, asset_version_id: version.id, actor_id: user.id,
    action: "submitted", metadata: { file_name: file.name },
  });

  const routed = await routeAssetOnOwnPath(supabase, assetId, user.id);
  if ("error" in routed) return { error: routed.error };

  await emitTrilhoEvent(supabase, assetId, "new_version");
  revalidatePath(`/assets/${assetId}`);
  return { success: true };
}

async function storeNewVersion(
  supabase: SupabaseClient,
  user: { id: string },
  assetId: string,
  file: File
) {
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
  const { data: pathInfo } = await supabase
    .from("assets")
    .select("approval_path:approval_paths(system_key)")
    .eq("id", assetId)
    .single();
  const pathSystemKey = (pathInfo as { approval_path: { system_key: string | null } | null } | null)
    ?.approval_path?.system_key;

  await supabase.from("assets").update({ status: "in_review" }).eq("id", assetId);
  await supabase.from("approval_instances")
    .update(newVersionInstanceUpdate(pathSystemKey))
    .eq("asset_id", assetId);

  // Audit event
  await supabase.from("audit_events").insert({
    asset_id: assetId, asset_version_id: version?.id, actor_id: user.id,
    action: "new_version", metadata: { version_num: nextVersion, file_name: file.name },
  });

  await emitTrilhoEvent(supabase, assetId, "new_version");

  revalidatePath(`/assets/${assetId}`);
  revalidatePath("/dashboard");
  return { success: true };
}
