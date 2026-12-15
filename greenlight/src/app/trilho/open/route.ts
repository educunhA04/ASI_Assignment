import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { findValidAccessLink } from "@/lib/integration/access-links";
import { readAssetStatus } from "@/lib/integration/review-requests";
import { prepareStudentSession } from "@/lib/integration/student-session";

const ROUTE = "GET /trilho/open";
const EXPIRED_PATH = "/trilho/expired";

function redirectTo(request: NextRequest, path: string): NextResponse {
  const response = NextResponse.redirect(new URL(path, request.url), 303);
  response.headers.set("cache-control", "no-store");
  // The incoming URL carries the token: never pass it on as a referrer.
  response.headers.set("referrer-policy", "no-referrer");
  return response;
}

// Public (see middleware): the access-link token is the authentication.
// Never log the token or the request URL.
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const admin = createAdminClient();
    const link = await findValidAccessLink(admin, request.nextUrl.searchParams.get("token"));
    if (!link) return redirectTo(request, EXPIRED_PATH);

    if ((await readAssetStatus(admin, link.assetId)) === "archived") return redirectTo(request, EXPIRED_PATH);

    const { hashedToken } = await prepareStudentSession(admin, link);

    // Verifying on the server sets the session cookies on this response.
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: hashedToken });
    if (error) {
      console.error(`[${ROUTE}] session could not be started: ${error.code ?? "no code"}`);
      return redirectTo(request, EXPIRED_PATH);
    }

    return redirectTo(request, `/assets/${link.assetId}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(`[${ROUTE}] unexpected error: ${message}`);
    return redirectTo(request, EXPIRED_PATH);
  }
}
