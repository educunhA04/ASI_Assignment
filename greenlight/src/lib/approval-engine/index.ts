import type { SupabaseClient } from "@supabase/supabase-js";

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
  const { data: paths } = await supabase
    .from("approval_paths")
    .select("*, steps:approval_steps(*)");

  if (!paths || paths.length === 0) return { error: "No approval paths configured" };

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

  const steps = (selectedPath.steps ?? []).sort(
    (a: { step_order: number }, b: { step_order: number }) => a.step_order - b.step_order
  );
  if (steps.length === 0) return { error: "Selected approval path has no steps" };

  // Update asset
  await supabase
    .from("assets")
    .update({ approval_path_id: selectedPath.id, status: "in_review" })
    .eq("id", assetId);

  // Create approval instance
  const { data: instance, error: instanceError } = await supabase
    .from("approval_instances")
    .insert({ asset_id: assetId, approval_path_id: selectedPath.id, current_step: 1, status: "in_progress" })
    .select()
    .single();

  if (instanceError) return { error: instanceError.message };

  // Write audit event
  await supabase.from("audit_events").insert({
    asset_id: assetId,
    actor_id: actorId,
    action: "routed",
    metadata: { path_name: selectedPath.name, step_count: steps.length },
  });

  return { success: true, instance };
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
