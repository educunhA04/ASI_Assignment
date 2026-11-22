import { test, expect } from "@playwright/test";

test("invalid invite token shows an error state, not a form", async ({ page }) => {
  await page.goto("/join/00000000-0000-0000-0000-000000000000");
  await expect(page.getByText(/invalid|not valid|expired/i)).toBeVisible();
  await expect(page.locator('input[name="password"]')).toHaveCount(0);
});
