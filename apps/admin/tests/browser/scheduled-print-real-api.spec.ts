import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { expect, test } from "@playwright/test";
import type { components } from "@alowalow/api-contract";

test("scheduled booking changes from planned to preparing and its receipts are delivered by the real agent", async ({ page }, info) => {
  test.skip(!process.env.SCHEDULED_PRINT_QA_FIXTURE, "Requires the isolated real-clock API/agent fixture");
  test.setTimeout(360_000);
  const fixture = JSON.parse(await readFile(process.env.SCHEDULED_PRINT_QA_FIXTURE!, "utf8")) as {
    apiBase: string;
    order: components["schemas"]["OrderResponseDto"];
    session: components["schemas"]["AuthSessionResponseDto"] & { accessExpiresAt: number };
  };
  expect(new URL(fixture.apiBase).hostname).toBe("127.0.0.1");
  const folder = dirname(process.env.SCHEDULED_PRINT_QA_FIXTURE!);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript((session) => {
    localStorage.setItem("alowalow.admin.locale", "tk");
    sessionStorage.setItem("alowalow.session.v1", JSON.stringify(session));
  }, fixture.session);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${fixture.apiBase}${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
  await page.goto("/orders");
  const summary = page.getByTestId(`order-kanban-summary-${fixture.order.id}`);
  await expect(summary).toContainText("Planly sargyt");
  await summary.click();
  const card = page.getByTestId(`order-kanban-card-${fixture.order.id}`);
  await expect(card.getByTestId(`order-delivery-window-${fixture.order.id}`)).toBeVisible();
  await expect(page.getByTestId(`order-confirm-packing-${fixture.order.id}`)).toHaveCount(0);
  await expect(page.getByTestId(`order-print-status-${fixture.order.id}`)).toHaveClass(/wait/);
  await card.screenshot({ path: resolve(folder, "planned-before.png") });
  await writeFile(resolve(folder, "browser-before.json"), JSON.stringify({ planned: true, at: new Date().toISOString(), text: await card.innerText() }, null, 2), { mode: 0o600 });
  await expect(summary).not.toContainText("Planly sargyt", { timeout: 300_000 });
  await expect(page.getByTestId(`order-confirm-packing-${fixture.order.id}`)).toBeVisible();
  await expect(page.getByTestId(`order-print-status-${fixture.order.id}`)).toHaveClass(/ok/, { timeout: 60_000 });
  await card.screenshot({ path: resolve(folder, "preparing-and-printed.png") });
  await writeFile(resolve(folder, "browser-after.json"), JSON.stringify({ planned: false, at: new Date().toISOString(), text: await card.innerText(), errors }, null, 2), { mode: 0o600 });
  expect(errors).toEqual([]);
  await info.attach("before", { path: resolve(folder, "planned-before.png"), contentType: "image/png" });
  await info.attach("after", { path: resolve(folder, "preparing-and-printed.png"), contentType: "image/png" });
});
