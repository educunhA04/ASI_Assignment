import { createAdminClient } from "@/lib/supabase/admin";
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
import { cancelReviewRequest, findReviewRequestRow } from "@/lib/integration/review-requests";
import { parseIdempotencyKey } from "@/lib/integration/schemas";
import { scheduleWebhook } from "@/lib/integration/webhooks";

const ROUTE = "POST /api/v1/review-requests/{id}/cancel";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const caller = authenticateApiKey(request.headers.get("authorization"));
    if (!caller) return problemResponse(401, DETAILS.unauthorized);

    const idempotency = parseIdempotencyKey(request.headers.get("idempotency-key"));
    if (!idempotency.ok) return problemResponse(400, idempotency.detail);

    const { id } = await ctx.params;
    const client = createAdminClient();
    const reviewRequest = await findReviewRequestRow(client, caller.system, id);
    if (!reviewRequest) return problemResponse(404, DETAILS.notFound);

    const keyHash = hashIdempotencyKey(idempotency.key);
    // The request has no body: the target is what makes two requests "the same".
    const requestHash = hashRequestBody({ op: "cancel_review_request", reviewRequestId: reviewRequest.id });
    const reservation = await reserveIdempotencyKey(client, caller.system, keyHash, requestHash);

    if (reservation.kind === "conflict") {
      return problemResponse(409, reservation.reason === "different_body" ? DETAILS.keyReused : DETAILS.keyInProgress);
    }
    // A replay returns the original response; the `cancelled` event was sent the first time.
    if (reservation.kind === "replay") return jsonResponse(reservation.status, reservation.body);

    try {
      const result = await cancelReviewRequest(client, caller.system, reviewRequest.id);

      if (result.kind === "not_found") {
        await releaseIdempotencyKey(client, caller.system, keyHash);
        return problemResponse(404, DETAILS.notFound);
      }
      if (result.kind === "final") {
        const body = problemBody(409, DETAILS.alreadyFinished);
        await completeIdempotencyKey(client, caller.system, keyHash, 409, body);
        return jsonResponse(409, body);
      }

      // The cancel is committed: the event goes out even if storing the response fails.
      scheduleWebhook(result.event);
      await completeIdempotencyKey(client, caller.system, keyHash, 200, result.reviewRequest);
      return jsonResponse(200, result.reviewRequest);
    } catch (error) {
      // 5xx are not stored: the client may retry with the same key.
      await releaseIdempotencyKey(client, caller.system, keyHash).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    return errorToProblem(ROUTE, error);
  }
}
