import { test, expect, type Page } from "@playwright/test";

const PASSWORD = "greenlight123";
const ADMIN = "lead@greenlight.com";

async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/dashboard");
}

test("invalid invite token shows an error state, not a form", async ({ page }) => {
  await page.goto("/join/00000000-0000-0000-0000-000000000000");
  await expect(page.getByText(/invalid|not valid|expired/i)).toBeVisible();
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
});

test("admin creates invite, new user joins and lands on /pending, admin assigns creator role, user reaches /dashboard", async ({
  page,
  browser,
}) => {
  const ts = Date.now();
  const uniqueEmail = `e2e${ts}@greenlight.com`;
  const uniqueName = `E2E User ${ts}`;

  // --- Step 1: Admin logs in ---
  await login(page, ADMIN);

  // --- Step 2: Admin creates an invite with no preset role ---
  await page.goto("/team");
  await page.waitForLoadState("networkidle");

  // Leave the role select at "Assign later" (default) and click Create
  const createButton = page.getByRole("button", { name: "Create invite link" });
  await expect(createButton).toBeVisible();
  await createButton.click();

  // Wait for the read-only invite URL input to appear
  const inviteInput = page.locator('input[type="text"][readonly]');
  await expect(inviteInput).toBeVisible();

  const inviteUrl = await inviteInput.inputValue();
  expect(inviteUrl).toContain("/join/");

  // Extract just the path+token portion for the new context navigation
  const invitePath = new URL(inviteUrl).pathname;

  // --- Step 3: New user opens the invite in a fresh browser context ---
  const newContext = await browser.newContext();
  const newPage = await newContext.newPage();

  await newPage.goto(inviteUrl);
  await newPage.waitForLoadState("networkidle");

  await expect(newPage.locator('input[name="full_name"]')).toBeVisible();

  await newPage.fill('input[name="full_name"]', uniqueName);
  await newPage.fill('input[name="email"]', uniqueEmail);
  await newPage.fill('input[name="password"]', PASSWORD);
  await newPage.click('button[type="submit"]');

  // --- Step 4: New user lands on /pending ---
  await newPage.waitForURL(/\/pending/, { timeout: 15_000 });
  await expect(newPage).toHaveURL(/\/pending/);

  // --- Step 5: Admin assigns 'creator' role to the new member ---
  await page.goto("/team");
  await page.waitForLoadState("networkidle");

  // Find the member row: each row is a flex div containing a <p> with the email text.
  // The email <p> has class "text-xs text-muted-c truncate"; scope to the parent row div.
  const emailP = page.locator("p.text-xs.truncate").filter({ hasText: uniqueEmail });
  await expect(emailP).toBeVisible({ timeout: 10_000 });

  // The row is the parent div that wraps the email paragraph
  const memberRow = emailP.locator("xpath=ancestor::div[contains(@class,'border-b')]");

  // Select 'creator' in the role <select> (first select in the row)
  const roleSelect = memberRow.locator("select").first();
  await roleSelect.selectOption("creator");

  // Now the Save button should be enabled (role changed from unassigned → creator)
  const saveButton = memberRow.getByRole("button", { name: "Save" });
  await expect(saveButton).toBeEnabled({ timeout: 5_000 });
  await saveButton.click();

  // Wait for the "Role updated." confirmation
  await expect(memberRow.getByText("Role updated.")).toBeVisible({ timeout: 10_000 });

  // --- Step 6: New user navigates to /dashboard — should NOT be redirected to /pending ---
  await newPage.goto("/dashboard");
  await newPage.waitForLoadState("networkidle");

  await expect(newPage).not.toHaveURL(/\/pending/);
  await expect(newPage).toHaveURL(/\/dashboard/);

  await newContext.close();

  // Keep admin's /team path in URL space (no navigation side-effects)
  void invitePath;
});
