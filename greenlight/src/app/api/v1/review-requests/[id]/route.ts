import { createAdminClient } from "@/lib/supabase/admin";
import { authenticateApiKey } from "@/lib/integration/api-key";
import { errorToProblem } from "@/lib/integration/handle-error";
import { DETAILS, jsonResponse, problemResponse } from "@/lib/integration/problem";
import { getReviewRequest } from "@/lib/integration/review-requests";

const ROUTE = "GET /api/v1/review-requests/{id}";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const caller = authenticateApiKey(request.headers.get("authorization"));
    if (!caller) return problemResponse(401, DETAILS.unauthorized);

    const { id } = await ctx.params;
    const reviewRequest = await getReviewRequest(createAdminClient(), caller.system, id);
    if (!reviewRequest) return problemResponse(404, DETAILS.notFound);

    return jsonResponse(200, reviewRequest);
  } catch (error) {
    return errorToProblem(ROUTE, error);
  }
}
