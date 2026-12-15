import type { ProblemDetails } from "@/types/trilho";

export type ProblemStatus = 400 | 401 | 404 | 409 | 422 | 500 | 503;

const TITLES: Record<ProblemStatus, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  404: "Not Found",
  409: "Conflict",
  422: "Unprocessable Content",
  500: "Internal Server Error",
  503: "Service Unavailable",
};

export const RETRY_AFTER_SECONDS = 30;

export const PROBLEM_CONTENT_TYPE = "application/problem+json";

export function problemBody(status: ProblemStatus, detail: string): ProblemDetails {
  return { type: "about:blank", title: TITLES[status], status, detail };
}

export function problemResponse(status: ProblemStatus, detail: string): Response {
  const headers = new Headers({ "content-type": PROBLEM_CONTENT_TYPE });
  if (status === 503) headers.set("retry-after", String(RETRY_AFTER_SECONDS));
  return new Response(JSON.stringify(problemBody(status, detail)), { status, headers });
}

export function jsonResponse(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  const contentType = status >= 400 ? PROBLEM_CONTENT_TYPE : "application/json";
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": contentType, ...extraHeaders },
  });
}

export const DETAILS = {
  unauthorized: "Missing or invalid API key.",
  notFound: "Review request not found.",
  invalidJson: "The request body is not valid JSON.",
  cancelled: "This review request is cancelled.",
  alreadyFinished: "The review request is already approved or cancelled.",
  activeExists: "An active review already exists for this application and document type.",
  keyReused: "This Idempotency-Key was used with a different request body.",
  keyInProgress: "A request with this Idempotency-Key is still in progress. Retry later.",
  internal: "Unexpected error. Retry later.",
  unavailable: "Service temporarily unavailable. Retry later.",
} as const;
