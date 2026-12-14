import { describe, it, expect } from "vitest";
import {
  createReviewRequestSchema,
  formatValidationError,
  parseIdempotencyKey,
} from "@/lib/integration/schemas";

// The `coverLetter` example from docs/integration/greenlight-api.yaml.
const contractExample = {
  externalApplicationId: "3f6c2a1e-8b4d-4c3a-9e2f-1a7b5d9c0e41",
  documentType: "cover_letter",
  job: {
    company: "Lumen Energy",
    role: "Operations Trainee",
    jobType: "Trainee programme",
    deadline: "2027-01-15",
  },
  student: {
    externalUserId: "usr_fict_0001",
    displayName: "Student A (fictional)",
  },
};

function clone(): typeof contractExample {
  return structuredClone(contractExample);
}

function detailFor(body: unknown): string {
  const result = createReviewRequestSchema.safeParse(body);
  if (result.success) throw new Error("expected validation to fail");
  return formatValidationError(result.error, body);
}

describe("createReviewRequestSchema", () => {
  it("accepts the contract example", () => {
    const result = createReviewRequestSchema.safeParse(contractExample);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(contractExample);
  });

  it("accepts every document type and a missing deadline", () => {
    for (const documentType of ["cv", "cover_letter", "portfolio"]) {
      const body = { ...clone(), documentType };
      delete (body.job as { deadline?: string }).deadline;
      expect(createReviewRequestSchema.safeParse(body).success).toBe(true);
    }
  });

  it("strips unknown fields (additive changes stay in v1)", () => {
    const result = createReviewRequestSchema.safeParse({ ...clone(), futureField: "x" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).not.toHaveProperty("futureField");
  });

  it("reports a missing nested field as required", () => {
    const body = clone();
    delete (body.job as { role?: string }).role;
    expect(detailFor(body)).toBe("job.role is required.");
  });

  it("rejects an unknown documentType", () => {
    expect(detailFor({ ...clone(), documentType: "essay" })).toBe(
      "documentType must be one of: cv, cover_letter, portfolio."
    );
  });

  it("rejects values that are too long or empty", () => {
    expect(detailFor({ ...clone(), externalApplicationId: "x".repeat(101) })).toBe(
      "externalApplicationId must be at most 100 characters."
    );
    const body = clone();
    body.student.displayName = "";
    expect(detailFor(body)).toBe("student.displayName must not be empty.");
    const long = clone();
    long.job.jobType = "y".repeat(101);
    expect(detailFor(long)).toBe("job.jobType must be at most 100 characters.");
  });

  it("rejects a deadline that is not a calendar date", () => {
    const body = clone();
    body.job.deadline = "15/01/2027";
    expect(detailFor(body)).toBe("job.deadline must be a date (YYYY-MM-DD).");
  });

  it("rejects a wrong type and a non-object body", () => {
    expect(detailFor({ ...clone(), externalApplicationId: 42 })).toBe("externalApplicationId must be a string.");
    expect(detailFor([])).toBe("The request body must be a JSON object.");
    expect(detailFor(null)).toBe("The request body must be a JSON object.");
  });
});

describe("parseIdempotencyKey", () => {
  it("accepts 1..255 characters", () => {
    expect(parseIdempotencyKey("5b2f8e9c-1d4a-4f7b-a6c3-0e8d2b7f9a15")).toEqual({
      ok: true,
      key: "5b2f8e9c-1d4a-4f7b-a6c3-0e8d2b7f9a15",
    });
    expect(parseIdempotencyKey("k".repeat(255)).ok).toBe(true);
  });

  it("rejects a missing, empty or too long key", () => {
    expect(parseIdempotencyKey(null)).toEqual({ ok: false, detail: "The Idempotency-Key header is required." });
    expect(parseIdempotencyKey("")).toEqual({ ok: false, detail: "The Idempotency-Key header is required." });
    expect(parseIdempotencyKey("k".repeat(256))).toEqual({
      ok: false,
      detail: "The Idempotency-Key header must be at most 255 characters.",
    });
  });
});
