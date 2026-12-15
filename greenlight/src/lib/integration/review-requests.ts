import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApprovalInstanceStatus, AssetStatus } from "@/types";
import type {
  ClientSystem,
  ReviewRequest,
  TrilhoEventSnapshot,
  TrilhoReviewRequestRow,
  WebhookEvent,
} from "@/types/trilho";
import { IntegrationError, toIntegrationError } from "./errors";
import { toReviewRequest } from "./review-request-state";
import { buildWebhookEvent, snapshotToStateInput } from "./webhooks";
import type { CreateReviewRequestInput } from "./schemas";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CreateResult = { kind: "created"; reviewRequest: ReviewRequest } | { kind: "active_exists" };

export async function createReviewRequest(
  client: SupabaseClient,
  system: ClientSystem,
  input: CreateReviewRequestInput
): Promise<CreateResult> {
  const { data, error } = await client.rpc("create_trilho_review_request", {
    p_client_system: system,
    p_external_application_id: input.externalApplicationId,
    p_document_type: input.documentType,
    p_external_user_id: input.student.externalUserId,
    p_display_name: input.student.displayName,
    p_job_company: input.job.company,
    p_job_role: input.job.role,
    p_job_type: input.job.jobType,
    p_job_deadline: input.job.deadline ?? null,
  });

  if (error?.code === "23505") return { kind: "active_exists" };
  if (error) throw toIntegrationError(error, "create review request");

  const link = (Array.isArray(data) ? data[0] : data) as TrilhoReviewRequestRow | null;
  if (!link) throw new IntegrationError("internal", "create review request: no row returned");

  return { kind: "created", reviewRequest: await loadReviewRequest(client, link) };
}

// Returns null for unknown ids and for ids owned by another calling system.
export async function findReviewRequestRow(
  client: SupabaseClient,
  system: ClientSystem,
  id: string
): Promise<TrilhoReviewRequestRow | null> {
  if (!UUID_PATTERN.test(id)) return null;

  const { data, error } = await client
    .from("trilho_review_requests")
    .select("*")
    .eq("id", id)
    .eq("client_system", system)
    .maybeSingle();
  if (error) throw toIntegrationError(error, "read review request");
  return (data as TrilhoReviewRequestRow | null) ?? null;
}

export async function getReviewRequest(
  client: SupabaseClient,
  system: ClientSystem,
  id: string
): Promise<ReviewRequest | null> {
  const row = await findReviewRequestRow(client, system, id);
  return row ? loadReviewRequest(client, row) : null;
}

export type CancelResult =
  | { kind: "not_found" }
  | { kind: "final" }
  | { kind: "cancelled"; reviewRequest: ReviewRequest; event: WebhookEvent };

type CancelRpcResult = { kind: "not_found" } | { kind: "final" } | { kind: "cancelled"; snapshot: TrilhoEventSnapshot };

// One transaction in the database (cancel_trilho_review_request): archive the
// asset, cancel the approval instance, close the link row, write the audit
// event and take the next sequence number for the `cancelled` event.
export async function cancelReviewRequest(
  client: SupabaseClient,
  system: ClientSystem,
  id: string
): Promise<CancelResult> {
  const { data, error } = await client.rpc("cancel_trilho_review_request", { p_id: id, p_client_system: system });
  if (error) throw toIntegrationError(error, "cancel review request");

  const result = data as CancelRpcResult | null;
  if (!result) throw new IntegrationError("internal", "cancel review request: no result");
  if (result.kind !== "cancelled") return result;

  return {
    kind: "cancelled",
    reviewRequest: toReviewRequest(snapshotToStateInput(result.snapshot)),
    event: buildWebhookEvent(result.snapshot),
  };
}

export async function readAssetStatus(client: SupabaseClient, assetId: string): Promise<AssetStatus> {
  const { data, error } = await client.from("assets").select("status").eq("id", assetId).single();
  if (error) throw toIntegrationError(error, "read asset status");
  if (!data) throw new IntegrationError("internal", "read asset status: missing");
  return (data as { status: AssetStatus }).status;
}

async function loadReviewRequest(client: SupabaseClient, link: TrilhoReviewRequestRow): Promise<ReviewRequest> {
  const { data: asset, error: assetError } = await client
    .from("assets")
    .select("status, approval_path_id")
    .eq("id", link.asset_id)
    .single();
  if (assetError) throw toIntegrationError(assetError, "read asset");
  if (!asset) throw new IntegrationError("internal", "read asset: missing");

  const { status, approval_path_id } = asset as { status: AssetStatus; approval_path_id: string | null };

  const [stepsRes, versionsRes, instanceRes] = await Promise.all([
    client
      .from("approval_steps")
      .select("step_order, reviewer_type")
      .eq("approval_path_id", approval_path_id)
      .order("step_order", { ascending: true }),
    client.from("asset_versions").select("version_num, is_current").eq("asset_id", link.asset_id),
    client
      .from("approval_instances")
      .select("current_step, status")
      .eq("asset_id", link.asset_id)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  for (const [res, what] of [
    [stepsRes, "read steps"],
    [versionsRes, "read versions"],
    [instanceRes, "read approval instance"],
  ] as const) {
    if (res.error) throw toIntegrationError(res.error, what);
  }

  return toReviewRequest({
    link,
    assetStatus: status,
    steps: (stepsRes.data ?? []) as { step_order: number; reviewer_type: string }[],
    versions: (versionsRes.data ?? []) as { version_num: number; is_current: boolean }[],
    instance: instanceRes.data as { current_step: number; status: ApprovalInstanceStatus } | null,
  });
}
