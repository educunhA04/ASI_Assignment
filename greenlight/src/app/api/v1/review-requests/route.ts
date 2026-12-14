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
import { createReviewRequest } from "@/lib/integration/review-requests";
import { createReviewRequestSchema, formatValidationError, parseIdempotencyKey } from "@/lib/integration/schemas";

const ROUTE = "POST /api/v1/review-requests";

export async function POST(request: Request): Promise<Response> {
  try {
    const caller = authenticateApiKey(request.headers.get("authorization"));
    if (!caller) return problemResponse(401, DETAILS.unauthorized);

    const idempotency = parseIdempotencyKey(request.headers.get("idempotency-key"));
    if (!idempotency.ok) return problemResponse(400, idempotency.detail);

    let raw: unknown;
    try {
      raw = JSON.parse(await request.text());
    } catch {
      return problemResponse(400, DETAILS.invalidJson);
    }

    const parsed = createReviewRequestSchema.safeParse(raw);
    if (!parsed.success) return problemResponse(422, formatValidationError(parsed.error, raw));

    const client = createAdminClient();
    const keyHash = hashIdempotencyKey(idempotency.key);
    const reservation = await reserveIdempotencyKey(client, caller.system, keyHash, hashRequestBody(raw));

    if (reservation.kind === "replay") return jsonResponse(reservation.status, reservation.body);
    if (reservation.kind === "conflict") {
      return problemResponse(409, reservation.reason === "different_body" ? DETAILS.keyReused : DETAILS.keyInProgress);
    }

    try {
      const result = await createReviewRequest(client, caller.system, parsed.data);
      if (result.kind === "active_exists") {
        const body = problemBody(409, DETAILS.activeExists);
        await completeIdempotencyKey(client, caller.system, keyHash, 409, body);
        return jsonResponse(409, body);
      }

      const { reviewRequest } = result;
      await completeIdempotencyKey(client, caller.system, keyHash, 201, reviewRequest);
      return jsonResponse(201, reviewRequest, { location: `/api/v1/review-requests/${reviewRequest.id}` });
    } catch (error) {
      // 5xx are not stored: the client may retry with the same key.
      await releaseIdempotencyKey(client, caller.system, keyHash).catch(() => undefined);
      throw error;
    }
  } catch (error) {
    return errorToProblem(ROUTE, error);
  }
}
