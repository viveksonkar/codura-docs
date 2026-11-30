/**
 * WordPress plugin (M4-01/M4-04/M4-07) on the `wp` compose profile: wp-admin settings with a
 * server-side "Test connection", launcher page rules, shortcode attributes. Skipped unless
 * E2E_WP_URL is set (e.g. http://localhost:8081).
 */
import { expect, test } from "@playwright/test";

const WP = process.env.E2E_WP_URL;
test.skip(!WP, "set E2E_WP_URL and run `docker compose --profile wp up -d`");

test("settings page tests the connection server-side", async ({ page }) => {
  await page.goto(`${WP}/wp-login.php`);
  await page.locator("#user_login").fill("admin");
  await page.locator("#user_pass").fill(process.env.E2E_WP_PASSWORD ?? "wp-admin-local");
  await page.locator("#wp-submit").click();
  await page.goto(`${WP}/wp-admin/options-general.php?page=codura-chat`);
  await expect(page.getByRole("heading", { name: "Codura Chat" })).toBeVisible();
  await expect(page.locator("#codura-key")).toHaveValue(/^pk_demo_wordpress_/);
  await page.getByRole("button", { name: "Test connection" }).click();
  await expect(page.locator(".notice-success")).toContainText('Connected to "Demo Help"');
});

test("launcher follows page rules; the shortcode renders inline with its attributes", async ({ page }) => {
  await page.goto(`${WP}/`);
  await expect(page.locator('codura-chat[mode="launcher"]')).toHaveCount(1);
  await expect(page.locator('codura-chat[mode="launcher"]')).toHaveAttribute("api", "http://localhost:8080");

  // Excluded page (inline block) shows no launcher.
  await page.goto(`${WP}/inline-help/`);
  await expect(page.locator('codura-chat[mode="inline"]')).toHaveCount(1);
  await expect(page.locator('codura-chat[mode="launcher"]')).toHaveCount(0);

  // [codura_chat lang="hi"]: Hindi UI regardless of the browser locale.
  await page.goto(`${WP}/shortcode-help/`);
  const chat = page.locator('codura-chat[mode="inline"]');
  await expect(chat).toHaveAttribute("lang", "hi");
  // Hindi UI (pre-chat email form first: the demo Assistant asks for an optional email).
  await expect(chat.locator(".prechat button, button.send").first()).toHaveText(/चैट शुरू करें|भेजें/);
});
