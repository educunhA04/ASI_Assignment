import { createAdminClient } from "@/lib/supabase/admin";
import { accessLinkExpiry, buildAccessUrl, createAccessLink } from "@/lib/integration/access-links";
import { authenticateApiKey } from "@/lib/integration/api-key";
import { errorToProblem } from "@/lib/integration/handle-error";
import {
  completeIdempotencyKey,
  hashIdempotencyKey,
  hashRequestBody,
  releaseIdempotencyKey,
  reserveIdempotencyKey,
} from "@/lib/integration/idempotency";
import { DETAILS, jsonResponse, problemBody, problemResponse } from "@/lib/integration/problem";
import { findReviewRequestRow, readAssetStatus } from "@/lib/integration/review-requests";
import { parseIdempotencyKey } from "@/lib/integration/schemas";
import type { AccessLink } from "@/types/trilho";

const ROUTE = "POST /api/v1/review-requests/{id}/access-links";

// What the idempotency store keeps for a 201: never the token or the URL.
interface StoredAccessLink {
  expiresAt: string;
}

function isStoredAccessLink(value: unknown): value is StoredAccessLink {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as Record<string, unknown>).expiresAt === "string"
  );
}

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const caller = authenticateApiKey(request.headers.get("authorization"));
    if (!caller) return problemResponse(401, DETAILS.unauthorized);

    const idempotency = parseIdempotencyKey(request.headers.get("idempotency-key"));
    if (!idempotency.ok) return problemResponse(400, idempotency.detail);

    const baseUrl = process.env.APP_BASE_URL;
    if (!baseUrl) {
      console.error(`[${ROUTE}] APP_BASE_URL is not configured`);
      return problemResponse(500, DETAILS.internal);
    }

    const { id } = await ctx.params;
    const client = createAdminClient();
    const reviewRequest = await findReviewRequestRow(client, caller.system, id);
    if (!reviewRequest) return problemResponse(404, DETAILS.notFound);

    const keyHash = hashIdempotencyKey(idempotency.key);
    // The request has no body: the target is what makes two requests "the same".
    const requestHash = hashRequestBody({ op: "create_access_link", reviewRequestId: reviewRequest.id });
    const reservation = await reserveIdempotencyKey(client, caller.system, keyHash, requestHash);

    if (reservation.kind === "conflict") {
      return problemResponse(409, reservation.reason === "different_body" ? DETAILS.keyReused : DETAILS.keyInProgress);
    }
    if (reservation.kind === "replay") {
      if (reservation.status === 201 && isStoredAccessLink(reservation.body)) {
        // The raw token was never stored: mint a new one that keeps the original expiry.
        const link = await createAccessLink(client, reviewRequest.id, new Date(reservation.body.expiresAt));
        return jsonResponse(201, toAccessLink(baseUrl, link), { "cache-control": "no-store" });
      }
      return jsonResponse(reservation.status, reservation.body);
    }

    try {
      if ((await readAssetStatus(client, reviewRequest.asset_id)) === "archived") {
        const body = problemBody(409, DETAILS.cancelled);
        await completeIdempotencyKey(client, caller.system, keyHash, 409, body);
        return jsonResponse(409, body);
      }

      const link = await createAccessLink(client, reviewRequest.id, accessLinkExpiry());
      const stored: StoredAccessLink = { expiresAt: link.expiresAt };
      await completeIdempotencyKey(client, caller.system, keyHash, 201, stored);
      return jsonResponse(201, toAccessLink(baseUrl, link), { "cache-control": "no-store" });
    } catch (error) {
      await releaseIdempotencyKey(client, caller.system, keyHash).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    return errorToProblem(ROUTE, error);
  }
}

function toAccessLink(baseUrl: string, link: { token: string; expiresAt: string }): AccessLink {
  return { url: buildAccessUrl(baseUrl, link.token), expiresAt: link.expiresAt };
}
