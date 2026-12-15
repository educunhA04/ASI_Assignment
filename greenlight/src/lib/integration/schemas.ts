import { z } from "zod";

export const DOCUMENT_TYPES = ["cv", "cover_letter", "portfolio"] as const;

const text = (max: number) => z.string().min(1).max(max);

// Mirrors CreateReviewRequest in docs/integration/greenlight-api.yaml.
// Unknown fields are stripped: new optional request fields are additive in v1.
export const createReviewRequestSchema = z.object({
  externalApplicationId: text(100),
  documentType: z.enum(DOCUMENT_TYPES),
  job: z.object({
    company: text(200),
    role: text(200),
    jobType: text(100),
    deadline: z.iso.date().optional(),
  }),
  student: z.object({
    externalUserId: text(100),
    displayName: text(200),
  }),
});

export type CreateReviewRequestInput = z.infer<typeof createReviewRequestSchema>;

function valueAt(input: unknown, path: PropertyKey[]): unknown {
  let current = input;
  for (const key of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<PropertyKey, unknown>)[key];
  }
  return current;
}

// One human-readable detail for the problem response, e.g. "job.role is required.".
export function formatValidationError(error: z.ZodError, input: unknown): string {
  const issue = error.issues[0];
  if (!issue || issue.path.length === 0) return "The request body must be a JSON object.";

  const field = issue.path.map(String).join(".");
  if (valueAt(input, issue.path) === undefined) return `${field} is required.`;

  switch (issue.code) {
    case "too_small":
      return `${field} must not be empty.`;
    case "too_big":
      return `${field} must be at most ${String(issue.maximum)} characters.`;
    case "invalid_value":
      return `${field} must be one of: ${issue.values.map(String).join(", ")}.`;
    case "invalid_format":
      return `${field} must be a date (YYYY-MM-DD).`;
    case "invalid_type":
      return `${field} must be ${issue.expected === "object" ? "an object" : `a ${issue.expected}`}.`;
    default:
      return `${field} is invalid.`;
  }
}

const IDEMPOTENCY_KEY_MAX = 255;

export function parseIdempotencyKey(
  header: string | null
): { ok: true; key: string } | { ok: false; detail: string } {
  if (!header) return { ok: false, detail: "The Idempotency-Key header is required." };
  if (header.length > IDEMPOTENCY_KEY_MAX) {
    return { ok: false, detail: `The Idempotency-Key header must be at most ${IDEMPOTENCY_KEY_MAX} characters.` };
  }
  return { ok: true, key: header };
}
