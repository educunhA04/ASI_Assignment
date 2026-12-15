import "server-only";
import { createHmac } from "node:crypto";
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TrilhoEventSnapshot, WebhookEvent, WebhookEventType } from "@/types/trilho";
import { toReviewRequest } from "./review-request-state";

export const WEBHOOK_MAX_ATTEMPTS = 3;
export const WEBHOOK_TIMEOUT_MS = 3000;
// Wait before attempt 2 and attempt 3.
const BACKOFF_MS = [500, 1000];
const LOG_PREFIX = "[trilho-webhook]";

type Env = Record<string, string | undefined>;
export type Scheduler = (task: () => Promise<void>) => void;

export function signWebhook(secret: string, timestamp: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex")}`;
}

export function snapshotToStateInput(snapshot: Omit<TrilhoEventSnapshot, "event_id" | "type" | "occurred_at">) {
  return {
    link: snapshot.link,
    assetStatus: snapshot.asset_status,
    steps: [...(snapshot.steps ?? [])].sort((a, b) => a.step_order - b.step_order),
    versions: snapshot.versions ?? [],
    instance: snapshot.instance ?? null,
  };
}

// data is the review request's state right after the event, mapped by the same
// toReviewRequest() the API uses, so a webhook and a GET never disagree.
export function buildWebhookEvent(snapshot: TrilhoEventSnapshot): WebhookEvent {
  const state = toReviewRequest(snapshotToStateInput(snapshot));
  return {
    eventId: snapshot.event_id,
    type: snapshot.type,
    sequence: snapshot.sequence,
    occurredAt: new Date(snapshot.occurred_at).toISOString(),
    reviewRequestId: state.id,
    externalApplicationId: state.externalApplicationId,
    data: {
      status: state.status,
      currentStep: state.currentStep,
      currentStepName: state.currentStepName,
      totalSteps: state.totalSteps,
      version: state.status === "approved" ? state.approvedVersion : state.latestVersion,
    },
  };
}

export function eventTypeForDecision(status: string | undefined): WebhookEventType | null {
  switch (status) {
    case "advanced":
      return "step_changed";
    case "fully_approved":
      return "approved";
    case "changes_requested":
      return "changes_requested";
    default:
      return null;
  }
}

// Returns null when the asset is not linked to a Trilho review request.
export async function recordTrilhoEvent(
  client: SupabaseClient,
  assetId: string,
  type: WebhookEventType
): Promise<WebhookEvent | null> {
  const { data, error } = await client.rpc("record_trilho_event", { p_asset_id: assetId, p_type: type });
  if (error) throw new Error(`record_trilho_event: ${(error as { code?: string }).code ?? "no code"}`);
  return data ? buildWebhookEvent(data as TrilhoEventSnapshot) : null;
}

export interface DeliveryOptions {
  url: string;
  secret: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  timeoutMs?: number;
}

export interface DeliveryOutcome {
  delivered: boolean;
  attempts: number;
  status: number | null;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Retries only network errors, timeouts and 5xx; any other status is final.
// Each attempt is signed with a fresh timestamp; the eventId never changes.
export async function deliverWebhook(event: WebhookEvent, options: DeliveryOptions): Promise<DeliveryOutcome> {
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => new Date());
  const body = JSON.stringify(event);
  const tag = `eventId=${event.eventId} type=${event.type}`;
  let status: number | null = null;

  for (let attempt = 1; attempt <= WEBHOOK_MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) await sleep(BACKOFF_MS[attempt - 2] ?? BACKOFF_MS[BACKOFF_MS.length - 1]);

    const timestamp = String(Math.floor(now().getTime() / 1000));
    try {
      const response = await doFetch(options.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-greenlight-timestamp": timestamp,
          "x-greenlight-signature": signWebhook(options.secret, timestamp, body),
        },
        body,
        signal: AbortSignal.timeout(options.timeoutMs ?? WEBHOOK_TIMEOUT_MS),
      });
      status = response.status;
    } catch (error) {
      status = null;
      const kind = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network_error";
      console.error(`${LOG_PREFIX} ${tag} status=${kind} attempt=${attempt}`);
      continue;
    }

    if (status < 500) {
      const delivered = status >= 200 && status < 300;
      const log = delivered ? console.info : console.error;
      log(`${LOG_PREFIX} ${tag} status=${status} attempt=${attempt}`);
      return { delivered, attempts: attempt, status };
    }
    console.error(`${LOG_PREFIX} ${tag} status=${status} attempt=${attempt}`);
  }

  return { delivered: false, attempts: WEBHOOK_MAX_ATTEMPTS, status };
}

// Delivery happens after the response is sent, so it never slows down or fails
// the reviewer's, student's or Trilho's own request.
export function scheduleWebhook(event: WebhookEvent, schedule: Scheduler = after, env: Env = process.env): void {
  const url = env.TRILHO_WEBHOOK_URL;
  const secret = env.TRILHO_WEBHOOK_SECRET;
  if (!url || !secret) {
    console.error(`${LOG_PREFIX} eventId=${event.eventId} type=${event.type} status=not_configured`);
    return;
  }
  schedule(async () => {
    await deliverWebhook(event, { url, secret });
  });
}

// For Server Actions: never throws, so a webhook problem can never undo or
// block the action itself. Trilho can reconcile with GET /review-requests/{id}.
export async function emitTrilhoEvent(
  client: SupabaseClient,
  assetId: string,
  type: WebhookEventType,
  schedule: Scheduler = after,
  env: Env = process.env
): Promise<WebhookEvent | null> {
  try {
    const event = await recordTrilhoEvent(client, assetId, type);
    if (event) scheduleWebhook(event, schedule, env);
    return event;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    console.error(`${LOG_PREFIX} type=${type} status=record_failed (${reason})`);
    return null;
  }
}
