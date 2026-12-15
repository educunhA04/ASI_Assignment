import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssetStatus } from "@/types";

const PRICE_CLAIM_KEYWORDS = ["%", "$", "off", "save", "discount", "free", "deal", "sale", "price"];

export function detectPriceClaim(text: string): boolean {
  const lower = text.toLowerCase();
  return PRICE_CLAIM_KEYWORDS.some((kw) => lower.includes(kw));
}

export async function routeAsset(
  supabase: SupabaseClient,
  assetId: string,
  assetName: string,
  channel: string,
  hasPriceClaim: boolean,
  actorId: string
) {
  // Find the best matching approval path
  const { data: allPaths } = await supabase
    .from("approval_paths")
    .select("*, steps:approval_steps(*)");

  // Integration-owned paths (e.g. Trilho) are never auto-selected for marketing assets.
  const paths = (allPaths ?? []).filter((p: { system_key?: string | null }) => !p.system_key);
  if (paths.length === 0) return { error: "No approval paths configured" };

  // Price claim → find path that mentions "price" in applies_when; fallback to first path
  let selectedPath = paths[0];
  if (hasPriceClaim) {
    const pricePath = paths.find((p) =>
      p.applies_when?.toLowerCase().includes("price") ||
      p.applies_when?.toLowerCase().includes("%") ||
      p.applies_when?.toLowerCase().includes("off")
    );
    if (pricePath) selectedPath = pricePath;
  }

  return startApproval(supabase, assetId, selectedPath, actorId);
}

interface PathWithSteps {
  id: string;
  name: string;
  steps?: { step_order: number }[] | null;
}

async function startApproval(supabase: SupabaseClient, assetId: string, path: PathWithSteps, actorId: string) {
  const steps = [...(path.steps ?? [])].sort((a, b) => a.step_order - b.step_order);
  if (steps.length === 0) return { error: "Selected approval path has no steps" };

  await supabase
    .from("assets")
    .update({ approval_path_id: path.id, status: "in_review" })
    .eq("id", assetId);

  const { data: instance, error: instanceError } = await supabase
    .from("approval_instances")
    .insert({ asset_id: assetId, approval_path_id: path.id, current_step: 1, status: "in_progress" })
    .select()
    .single();

  if (instanceError) return { error: instanceError.message };

  await supabase.from("audit_events").insert({
    asset_id: assetId,
    actor_id: actorId,
    action: "routed",
    metadata: { path_name: path.name, step_count: steps.length },
  });

  return { success: true, instance };
}

// For assets whose path was fixed when they were created (Trilho reviews):
// start on the asset's own path. Never falls back to automatic selection,
// which ignores system paths (D3).
export async function routeAssetOnOwnPath(supabase: SupabaseClient, assetId: string, actorId: string) {
  const { data: asset } = await supabase
    .from("assets")
    .select("approval_path_id")
    .eq("id", assetId)
    .single();
  const pathId = (asset as { approval_path_id: string | null } | null)?.approval_path_id;
  if (!pathId) return { error: "This asset has no approval path" };

  const { data: path } = await supabase
    .from("approval_paths")
    .select("id, name, steps:approval_steps(step_order)")
    .eq("id", pathId)
    .single();
  if (!path) return { error: "Approval path not found" };

  return startApproval(supabase, assetId, path as PathWithSteps, actorId);
}

export type StudentUploadMode = "first" | "next" | "read_only";

// What a Trilho student may upload: version 1 while the review waits for its
// document, a new version after changes were requested, nothing otherwise.
export function studentUploadMode(status: AssetStatus, versionCount: number): StudentUploadMode {
  if (status === "draft" && versionCount === 0) return "first";
  if (status === "changes_requested" && versionCount > 0) return "next";
  return "read_only";
}

// The Trilho document-review path (migration 0007).
export const TRILHO_PATH_SYSTEM_KEY = "trilho_document_review";

// How the approval instance restarts when a new version is uploaded. Trilho
// reviews resume at the step that requested changes (current_step is left
// as it is); every other path restarts at step 1, as it always has.
export function newVersionInstanceUpdate(
  pathSystemKey: string | null | undefined
): { status: "in_progress"; current_step?: number } {
  if (pathSystemKey === TRILHO_PATH_SYSTEM_KEY) return { status: "in_progress" };
  return { status: "in_progress", current_step: 1 };
}

export async function advanceApproval(
  supabase: SupabaseClient,
  assetId: string,
  instanceId: string,
  stepOrder: number,
  assetVersionId: string,
  reviewerId: string,
  decision: "approved" | "changes_requested",
  comment: string | null
) {
  // Record decision
  await supabase.from("step_decisions").insert({
    approval_instance_id: instanceId,
    step_order: stepOrder,
    asset_version_id: assetVersionId,
    reviewer_id: reviewerId,
    decision,
    comment,
  });

  // Write audit event
  await supabase.from("audit_events").insert({
    asset_id: assetId,
    asset_version_id: assetVersionId,
    actor_id: reviewerId,
    action: decision === "approved" ? "approved_step" : "changes_requested",
    metadata: { step_order: stepOrder, comment },
  });

  if (decision === "changes_requested") {
    await supabase.from("assets").update({ status: "changes_requested" }).eq("id", assetId);
    await supabase.from("approval_instances").update({ status: "changes_requested" }).eq("id", instanceId);
    return { status: "changes_requested" as const };
  }

  // Check if there is a next step
  const { data: instance } = await supabase
    .from("approval_instances")
    .select("approval_path_id")
    .eq("id", instanceId)
    .single();

  const { data: steps } = await supabase
    .from("approval_steps")
    .select("*")
    .eq("approval_path_id", instance!.approval_path_id)
    .order("step_order", { ascending: true });

  const nextStep = (steps ?? []).find((s: { step_order: number }) => s.step_order === stepOrder + 1);

  if (nextStep) {
    await supabase.from("approval_instances").update({ current_step: nextStep.step_order }).eq("id", instanceId);
    return { status: "advanced", nextStep: nextStep.step_order };
  }

  // All steps done → fully approved
  await supabase.from("assets").update({ status: "approved" }).eq("id", assetId);
  await supabase.from("approval_instances").update({
    status: "approved",
    completed_at: new Date().toISOString(),
  }).eq("id", instanceId);

  await supabase.from("audit_events").insert({
    asset_id: assetId,
    actor_id: reviewerId,
    action: "fully_approved",
    metadata: {},
  });

  return { status: "fully_approved" };
}

interface StepLike {
  step_order: number;
  reviewer_type: string;
}

// A reviewer may only decide on the step that matches their own specialty
// (brand / legal / exec). Pure so it is trivial to reason about.
export function authorizeReviewerForStep(
  reviewerType: string | null | undefined,
  currentStep: number | null | undefined,
  steps: StepLike[]
): { ok: true; step: StepLike } | { ok: false; reason: string } {
  const step = steps.find((s) => s.step_order === currentStep);
  if (!step) return { ok: false, reason: "This asset is not awaiting a decision" };
  if (!reviewerType || reviewerType !== step.reviewer_type) {
    return { ok: false, reason: `This step needs a ${step.reviewer_type} reviewer` };
  }
  return { ok: true, step };
}

// Server-side guard: reads the live instance and the step it is on, then
// checks the reviewer is the right type. Returns the authoritative current
// step so callers never trust a client-supplied step order.
export async function assertReviewerCanDecide(
  supabase: SupabaseClient,
  instanceId: string,
  reviewerType: string | null | undefined
): Promise<{ ok: true; currentStep: number } | { ok: false; reason: string }> {
  const { data: instance } = await supabase
    .from("approval_instances")
    .select("current_step, status, approval_path_id")
    .eq("id", instanceId)
    .single();

  if (!instance || instance.status !== "in_progress") {
    return { ok: false, reason: "This asset is not awaiting a decision" };
  }

  const { data: steps } = await supabase
    .from("approval_steps")
    .select("step_order, reviewer_type")
    .eq("approval_path_id", instance.approval_path_id);

  const auth = authorizeReviewerForStep(reviewerType, instance.current_step, (steps as StepLike[]) ?? []);
  if (!auth.ok) return auth;
  return { ok: true, currentStep: instance.current_step };
}
