import { IntegrationError } from "./errors";
import { DETAILS, problemResponse } from "./problem";

// Last-resort mapping for API routes: never a blank or HTML error page.
// Logs only the error's own message (DB codes), never request headers or bodies.
export function errorToProblem(route: string, error: unknown): Response {
  if (error instanceof IntegrationError && error.kind === "unavailable") {
    console.error(`[${route}] dependency unavailable: ${error.message}`);
    return problemResponse(503, DETAILS.unavailable);
  }
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`[${route}] unexpected error: ${message}`);
  return problemResponse(500, DETAILS.internal);
}
