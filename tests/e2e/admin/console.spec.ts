/**
 * Admin Console UI e2e (M1-14) plus the M2 pages: sign in → Knowledge Base with an ingested
 * Document → Assistant Playground answer with Citations → Channels (hosted link + QR, new widget
 * key + snippet) → Conversations → Insights. Real models; demo Tenant.
 */
import { expect, test } from "@playwright/test";
import { DEMO } from "../lib/api";

test("Tenant Admin: documents, playground, channels, conversations, insights", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(DEMO.admin);
  await page.getByLabel("Password").fill(DEMO.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Knowledge Bases" }).click();
  await page.getByRole("link", { name: "Demo documents" }).click();
  await expect(page.getByText("x200-manual.md")).toBeVisible();

  await nav.getByRole("link", { name: "Assistants" }).click();
  await page.getByRole("link", { name: "Demo Help" }).click();
  await page.getByPlaceholder("Ask a question…").fill("How long is the X200 warranty?");
  await page.getByRole("button", { name: "Send" }).click();
  const answer = page.locator(".playground .msg-assistant").last();
  await expect(answer.locator(".md")).toContainText("24");
  await expect(answer.locator(".cite").first()).toContainText("X200");

  await nav.getByRole("link", { name: "Channels" }).click();
  await expect(page.getByRole("heading", { name: "Hosted Chat Page" })).toBeVisible();
  await expect(page.getByRole("link", { name: /\/c\/demo\/help$/ })).toBeVisible();
  await expect(page.getByRole("img", { name: "QR code for the chat page" })).toBeVisible();
  await page.getByRole("button", { name: "New Channel Key" }).click();
  await page.getByRole("dialog").getByLabel("Label").fill("E2E site");
  const origin = `https://shop-${Date.now().toString(36)}.e2e.example`;
  await page.locator("textarea[placeholder='https://www.example.com']").first().fill(origin);
  await page.getByRole("button", { name: "Create key" }).click();
  await expect(page.locator("pre.snippet").first()).toContainText("data-key=\"pk_");
  await expect(page.getByRole("cell", { name: origin })).toBeVisible();

  await nav.getByRole("link", { name: "Conversations" }).click();
  await expect(page.locator("table tbody tr").first()).toBeVisible();
  await page.locator("table tbody tr td a").first().click();
  await expect(page.getByRole("heading", { name: "Conversation" })).toBeVisible();

  await nav.getByRole("link", { name: "Insights" }).click();
  await expect(page.getByRole("heading", { name: "Unanswered questions" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Visitor emails" })).toBeVisible();
});

test("Tenant User: read-only, no keys or Visitor emails", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("user@demo.test");
  await page.getByLabel("Password").fill(DEMO.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Insights" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Channels" })).toHaveCount(0);
  await nav.getByRole("link", { name: "Insights" }).click();
  await expect(page.getByRole("heading", { name: "Unanswered questions" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Visitor emails" })).toHaveCount(0);
});

test("Appearance: the theme applies at once, survives a reload and stays on this device", async ({ page }) => {
  const html = page.locator("html");
  const ground = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/login");
  await page.getByLabel("Email").fill(DEMO.admin);
  await page.getByLabel("Password").fill(DEMO.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  expect(await ground()).toBe("rgb(255, 255, 255)");

  await page.getByRole("button", { name: /Demo|admin@demo\.test/ }).click();
  await page.getByRole("link", { name: "Appearance" }).click();
  const writes: string[] = [];
  page.on("request", (r) => r.method() !== "GET" && writes.push(r.url()));
  await page.getByRole("radio", { name: "Dark" }).check();
  await page.getByRole("radio", { name: "Plum" }).check();
  await expect(html).toHaveAttribute("data-colour", "plum");
  expect(await ground()).toBe("rgb(24, 18, 24)");

  await page.reload();
  await expect(page.getByRole("radio", { name: "Plum" })).toBeChecked();
  expect(await ground()).toBe("rgb(24, 18, 24)");

  // "Match my device" follows the operating system, live.
  await page.getByRole("radio", { name: "Match my device" }).check();
  expect(await ground()).toBe("rgb(255, 255, 255)");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await ground()).toBe("rgb(24, 18, 24)");
  expect(writes).toEqual([]);
});

test("Phone: the menu opens, navigates and closes; no page scrolls sideways", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email").fill(DEMO.admin);
  await page.getByLabel("Password").fill(DEMO.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toBeHidden();
  for (const [link, heading] of [["Knowledge Bases", "Knowledge Bases"], ["Channels", "Channels"], ["Conversations", "Conversations"], ["Insights", "Insights"], ["Users", "Users"], ["Billing", "Billing"], ["Settings", "Settings"]] as const) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await nav.getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(nav).toBeHidden();
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), link).toBeLessThanOrEqual(390);
  }
});
