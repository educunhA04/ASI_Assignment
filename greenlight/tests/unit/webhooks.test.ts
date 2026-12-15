import { describe, it, expect, vi, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import {
  WEBHOOK_MAX_ATTEMPTS,
  buildWebhookEvent,
  deliverWebhook,
  emitTrilhoEvent,
  eventTypeForDecision,
  scheduleWebhook,
  signWebhook,
} from "@/lib/integration/webhooks";
import type { TrilhoEventSnapshot, WebhookEvent, WebhookEventType } from "@/types/trilho";
import { createSupabaseMock, findCall } from "./supabase-mock";

const RR_ID = "0b8f7c2e-5a41-4d3b-9e6f-2c1a7d8e9f00";
const APP_ID = "3f6c2a1e-8b4d-4c3a-9e2f-1a7b5d9c0e41";
const ASSET_ID = "a5e7c1d2-3b4f-4a6e-8c9d-0f1e2d3c4b5a";
const SECRET = "whsec-fictional-test-secret-0001";
const URL_ = "https://trilho.example.com/api/v1/webhooks/greenlight";

const STEPS = [
  { step_order: 1, reviewer_type: "peer" },
  { step_order: 2, reviewer_type: "career_service" },
  { step_order: 3, reviewer_type: "mentor" },
];

function snapshot(over: Partial<TrilhoEventSnapshot>): TrilhoEventSnapshot {
  return {
    event_id: "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b",
    type: "new_version",
    sequence: 1,
    occurred_at: "2026-12-14T10:30:00+00:00",
    link: {
      id: RR_ID,
      external_application_id: APP_ID,
      sequence: 1,
      created_at: "2026-12-14T10:00:00+00:00",
      updated_at: "2026-12-14T10:30:00+00:00",
    },
    asset_status: "in_review",
    steps: STEPS,
    versions: [{ version_num: 1, is_current: true }],
    instance: { current_step: 1, status: "in_progress" },
    ...over,
  };
}

function expected(type: WebhookEventType, sequence: number, data: WebhookEvent["data"], occurredAt: string): WebhookEvent {
  return {
    eventId: "6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b",
    type,
    sequence,
    occurredAt,
    reviewRequestId: RR_ID,
    externalApplicationId: APP_ID,
    data,
  };
}

describe("buildWebhookEvent — exact contract bodies", () => {
  it("new_version (version 1, review starts at step 1)", () => {
    const event = buildWebhookEvent(snapshot({}));
    expect(event).toEqual(
      expected("new_version", 1, {
        status: "in_review", currentStep: 1, currentStepName: "Peer review", totalSteps: 3, version: 1,
      }, "2026-12-14T10:30:00.000Z")
    );
    expect(Object.keys(event).sort()).toEqual(
      ["data", "eventId", "externalApplicationId", "occurredAt", "reviewRequestId", "sequence", "type"]
    );
    expect(Object.keys(event.data).sort()).toEqual(["currentStep", "currentStepName", "status", "totalSteps", "version"]);
  });

  it("step_changed (step 1 approved, step 2 starts)", () => {
    const event = buildWebhookEvent(snapshot({
      type: "step_changed", sequence: 2, occurred_at: "2026-12-15T09:10:00Z",
      instance: { current_step: 2, status: "in_progress" },
    }));
    expect(event).toEqual(expected("step_changed", 2, {
      status: "in_review", currentStep: 2, currentStepName: "Career Service review", totalSteps: 3, version: 1,
    }, "2026-12-15T09:10:00.000Z"));
  });

  it("changes_requested (at step 2)", () => {
    const event = buildWebhookEvent(snapshot({
      type: "changes_requested", sequence: 3, occurred_at: "2026-12-15T16:20:00Z",
      asset_status: "changes_requested", instance: { current_step: 2, status: "changes_requested" },
    }));
    expect(event).toEqual(expected("changes_requested", 3, {
      status: "changes_requested", currentStep: 2, currentStepName: "Career Service review", totalSteps: 3, version: 1,
    }, "2026-12-15T16:20:00.000Z"));
  });

  it("new_version (version 2 resumes at the step that requested changes)", () => {
    const event = buildWebhookEvent(snapshot({
      type: "new_version", sequence: 4, occurred_at: "2026-12-16T08:00:00Z",
      versions: [{ version_num: 1, is_current: false }, { version_num: 2, is_current: true }],
      instance: { current_step: 2, status: "in_progress" },
    }));
    expect(event.data).toEqual({
      status: "in_review", currentStep: 2, currentStepName: "Career Service review", totalSteps: 3, version: 2,
    });
    expect(event.sequence).toBe(4);
  });

  it("approved (data.version is the approved version)", () => {
    const event = buildWebhookEvent(snapshot({
      type: "approved", sequence: 6, occurred_at: "2026-12-17T11:45:00Z", asset_status: "approved",
      versions: [{ version_num: 1, is_current: false }, { version_num: 2, is_current: true }],
      instance: { current_step: 3, status: "approved" },
    }));
    expect(event).toEqual(expected("approved", 6, {
      status: "approved", currentStep: 3, currentStepName: "Mentor review", totalSteps: 3, version: 2,
    }, "2026-12-17T11:45:00.000Z"));
  });

  it("cancelled (after upload, at step 1)", () => {
    const event = buildWebhookEvent(snapshot({
      type: "cancelled", sequence: 2, occurred_at: "2026-12-14T11:05:00Z", asset_status: "archived",
      instance: { current_step: 1, status: "cancelled" },
    }));
    expect(event).toEqual(expected("cancelled", 2, {
      status: "cancelled", currentStep: 1, currentStepName: "Peer review", totalSteps: 3, version: 1,
    }, "2026-12-14T11:05:00.000Z"));
  });

  it("cancelled before any upload has no step and no version", () => {
    const event = buildWebhookEvent(snapshot({
      type: "cancelled", sequence: 1, asset_status: "archived", versions: [], instance: null,
    }));
    expect(event.data).toEqual({ status: "cancelled", currentStep: null, currentStepName: null, totalSteps: 3, version: null });
  });
});

describe("eventTypeForDecision", () => {
  it("maps the engine result to the event type", () => {
    expect(eventTypeForDecision("advanced")).toBe("step_changed");
    expect(eventTypeForDecision("fully_approved")).toBe("approved");
    expect(eventTypeForDecision("changes_requested")).toBe("changes_requested");
    expect(eventTypeForDecision(undefined)).toBeNull();
  });
});

describe("signWebhook", () => {
  it("is sha256=<hex HMAC-SHA256 of '<timestamp>.<raw body>'> with the shared secret", () => {
    const timestamp = "1797416400";
    const body = '{"eventId":"evt_0001","type":"new_version","sequence":1}';
    const independent = createHmac("sha256", SECRET).update(`${timestamp}.${body}`, "utf8").digest("hex");

    const signature = signWebhook(SECRET, timestamp, body);
    expect(signature).toBe(`sha256=${independent}`);
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
  });

  it("changes when the timestamp or a single body byte changes", () => {
    const base = signWebhook(SECRET, "1797416400", "{}");
    expect(signWebhook(SECRET, "1797416401", "{}")).not.toBe(base);
    expect(signWebhook(SECRET, "1797416400", "{ }")).not.toBe(base);
  });
});

describe("deliverWebhook", () => {
  const event = buildWebhookEvent(snapshot({}));
  const noSleep = vi.fn(async () => undefined);
  const now = () => new Date("2026-12-14T10:30:05Z");

  afterEach(() => {
    vi.restoreAllMocks();
    noSleep.mockClear();
  });

  function silenceLogs() {
    const lines: string[] = [];
    const capture = (...args: unknown[]) => { lines.push(args.map(String).join(" ")); };
    vi.spyOn(console, "log").mockImplementation(capture);
    vi.spyOn(console, "info").mockImplementation(capture);
    vi.spyOn(console, "warn").mockImplementation(capture);
    vi.spyOn(console, "error").mockImplementation(capture);
    return lines;
  }

  it("POSTs the raw JSON body with the signature headers Trilho verifies", async () => {
    silenceLogs();
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    const outcome = await deliverWebhook(event, { url: URL_, secret: SECRET, fetch: fetchMock, sleep: noSleep, now });

    expect(outcome).toEqual({ delivered: true, attempts: 1, status: 204 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(URL_);
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    const timestamp = headers.get("x-greenlight-timestamp");
    expect(timestamp).toBe(String(Math.floor(now().getTime() / 1000)));
    expect(headers.get("content-type")).toBe("application/json");
    const raw = init?.body as string;
    expect(JSON.parse(raw)).toEqual(event);
    const independent = createHmac("sha256", SECRET).update(`${timestamp}.${raw}`, "utf8").digest("hex");
    expect(headers.get("x-greenlight-signature")).toBe(`sha256=${independent}`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("retries a 5xx and stops at the first success", async () => {
    silenceLogs();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const outcome = await deliverWebhook(event, { url: URL_, secret: SECRET, fetch: fetchMock, sleep: noSleep, now });
    expect(outcome).toEqual({ delivered: true, attempts: 2, status: 204 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(noSleep).toHaveBeenCalledTimes(1);
  });

  it("retries network errors and timeouts", async () => {
    silenceLogs();
    const timeout = new DOMException("The operation timed out.", "TimeoutError");
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const outcome = await deliverWebhook(event, { url: URL_, secret: SECRET, fetch: fetchMock, sleep: noSleep, now });
    expect(outcome).toEqual({ delivered: true, attempts: 3, status: 204 });
  });

  it.each([400, 401, 404, 422])("does not retry a %i (4xx is final)", async (status) => {
    silenceLogs();
    const fetchMock = vi.fn(async () => new Response(null, { status }));
    const outcome = await deliverWebhook(event, { url: URL_, secret: SECRET, fetch: fetchMock, sleep: noSleep, now });
    expect(outcome).toEqual({ delivered: false, attempts: 1, status });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(noSleep).not.toHaveBeenCalled();
  });

  it(`gives up after ${WEBHOOK_MAX_ATTEMPTS} attempts`, async () => {
    silenceLogs();
    const fetchMock = vi.fn(async () => new Response(null, { status: 500 }));
    const outcome = await deliverWebhook(event, { url: URL_, secret: SECRET, fetch: fetchMock, sleep: noSleep, now });
    expect(WEBHOOK_MAX_ATTEMPTS).toBe(3);
    expect(outcome).toEqual({ delivered: false, attempts: 3, status: 500 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the same eventId on every attempt", async () => {
    silenceLogs();
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 502 }));
    await deliverWebhook(event, { url: URL_, secret: SECRET, fetch: fetchMock, sleep: noSleep, now });
    const ids = fetchMock.mock.calls.map(([, init]) => (JSON.parse(init?.body as string) as WebhookEvent).eventId);
    expect(new Set(ids)).toEqual(new Set([event.eventId]));
  });

  it("logs eventId, type and status — never the secret, the signature or the body", async () => {
    const lines = silenceLogs();
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    await deliverWebhook(event, { url: URL_, secret: SECRET, fetch: fetchMock, sleep: noSleep, now });

    const all = lines.join("\n");
    expect(lines.length).toBeGreaterThan(0);
    expect(all).toContain(event.eventId);
    expect(all).toContain("new_version");
    expect(all).toContain("404");
    expect(all).not.toContain(SECRET);
    expect(all).not.toContain("sha256=");
    expect(all).not.toContain(APP_ID);
    expect(all).not.toContain(URL_);
  });
});

describe("scheduleWebhook", () => {
  afterEach(() => vi.restoreAllMocks());

  it("does nothing but log when the webhook is not configured", () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(" ")); });
    const schedule = vi.fn();
    scheduleWebhook(buildWebhookEvent(snapshot({})), schedule, {});
    expect(schedule).not.toHaveBeenCalled();
    expect(lines.join("\n")).toContain("not_configured");
  });

  it("hands the delivery to the scheduler (after()) when configured", () => {
    const schedule = vi.fn();
    scheduleWebhook(buildWebhookEvent(snapshot({})), schedule, { TRILHO_WEBHOOK_URL: URL_, TRILHO_WEBHOOK_SECRET: SECRET });
    expect(schedule).toHaveBeenCalledTimes(1);
  });
});

describe("emitTrilhoEvent", () => {
  afterEach(() => vi.restoreAllMocks());

  it("records the event through record_trilho_event with the asset and type", async () => {
    const { client, calls } = createSupabaseMock((call) =>
      call.op === "rpc" ? { data: snapshot({ type: "step_changed", sequence: 2 }), error: null } : undefined
    );
    const schedule = vi.fn();
    const event = await emitTrilhoEvent(client, ASSET_ID, "step_changed", schedule, {
      TRILHO_WEBHOOK_URL: URL_, TRILHO_WEBHOOK_SECRET: SECRET,
    });
    expect(findCall(calls, "record_trilho_event", "rpc")?.payload).toEqual({ p_asset_id: ASSET_ID, p_type: "step_changed" });
    expect(event?.type).toBe("step_changed");
    expect(event?.sequence).toBe(2);
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it("sends nothing for a marketing asset (the RPC returns null)", async () => {
    const { client } = createSupabaseMock(() => ({ data: null, error: null }));
    const schedule = vi.fn();
    const event = await emitTrilhoEvent(client, ASSET_ID, "approved", schedule, {
      TRILHO_WEBHOOK_URL: URL_, TRILHO_WEBHOOK_SECRET: SECRET,
    });
    expect(event).toBeNull();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("never throws: a failed record is logged without details and nothing is sent", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(" ")); });
    const { client } = createSupabaseMock(() => ({ data: null, error: { code: "P0001", message: "state mismatch" } }));
    const schedule = vi.fn();
    await expect(emitTrilhoEvent(client, ASSET_ID, "approved", schedule, {})).resolves.toBeNull();
    expect(schedule).not.toHaveBeenCalled();
    expect(lines.join("\n")).toContain("approved");
  });
});
