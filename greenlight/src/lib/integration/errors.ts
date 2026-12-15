export type IntegrationErrorKind = "unavailable" | "internal";

export class IntegrationError extends Error {
  constructor(
    readonly kind: IntegrationErrorKind,
    message: string
  ) {
    super(message);
    this.name = "IntegrationError";
  }
}

interface DbErrorLike {
  code?: string | null;
  message?: string | null;
}

// PGRST000–PGRST003: PostgREST could not reach / pool the database.
const UNAVAILABLE_CODES = new Set(["PGRST000", "PGRST001", "PGRST002", "PGRST003", "57P01", "57P03", "53300"]);

export function toIntegrationError(error: DbErrorLike, context: string): IntegrationError {
  const code = error.code ?? "";
  const message = error.message ?? "";
  const unreachable = UNAVAILABLE_CODES.has(code) || /fetch failed|ECONNREFUSED|ETIMEDOUT|network/i.test(message);
  return new IntegrationError(unreachable ? "unavailable" : "internal", `${context}: ${code || "no code"} ${message}`.trim());
}
