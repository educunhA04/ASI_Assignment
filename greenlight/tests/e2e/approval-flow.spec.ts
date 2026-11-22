import { test, expect, type Page } from "@playwright/test";

/**
 * Critical user flow, end to end against the real database:
 *   creator submits an asset  →  it routes into an approval path
 *   →  a reviewer approves the first step
 *   →  the audit trail records every action.
 *
 * Each run creates a uniquely-named asset so repeated runs never collide.
 */

const PASSWORD = "greenlight123";
const CREATOR = "marco@greenlight.com";
const REVIEWER = "jane@greenlight.com"; // brand reviewer = first step of the standard path

// 1x1 transparent PNG, enough to satisfy the required file upload.
const PNG_1x1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard");
}

async function signOut(page: Page) {
  await page.click('button[title="Sign out"]');
  await page.waitForURL("**/login");
}

test("creator submits an asset, reviewer approves, audit trail records it", async ({ page }) => {
  const assetName = `E2E Launch Teaser ${Date.now()}`;

  // --- Creator submits a new asset ---
  await login(page, CREATOR);
  await page.goto("/assets/new");
  await page.waitForLoadState("networkidle"); // let the client finish hydrating

  await page.fill('input[name="name"]', assetName);
  await page.selectOption('select[name="campaign_id"]', { label: "Black Friday 2026" });
  await page.selectOption('select[name="channel"]', "social");
  await page.setInputFiles('input[name="file"]', {
    name: "teaser.png",
    mimeType: "image/png",
    buffer: PNG_1x1,
  });
  // Guard against interacting before hydration: confirm the selection stuck.
  await expect(page.locator('select[name="campaign_id"]')).not.toHaveValue("");
  await page.click('button[type="submit"]');

  // Redirects to the new asset's review page.
  await page.waitForURL(/\/assets\/[0-9a-f-]{36}$/);
  const assetId = page.url().split("/assets/")[1];
  await expect(page.getByRole("heading", { name: assetName })).toBeVisible();

  await signOut(page);

  // --- Reviewer approves the first step ---
  await login(page, REVIEWER);
  await page.goto(`/assets/${assetId}`);

  const approveButton = page.getByRole("button", { name: /Approve/ });
  await expect(approveButton).toBeVisible();

  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.status() === 200),
    approveButton.click(),
  ]);

  // --- Audit trail reflects the full history for this asset ---
  await page.goto(`/audit-trail?asset=${assetId}`);
  await expect(page.getByText("Submitted")).toBeVisible();
  await expect(page.getByText("Routed")).toBeVisible();
  await expect(page.getByText("Approved step")).toBeVisible();
});
