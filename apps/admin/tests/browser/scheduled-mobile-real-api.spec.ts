import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("Android checkout order appears in the real local admin queue", async ({ page }, info) => {
  test.skip(!process.env.LOCAL_CHECKOUT_QA_FIXTURE, "Requires the private local-only Android checkout fixture");
  const fixture = JSON.parse(await readFile(process.env.LOCAL_CHECKOUT_QA_FIXTURE!, "utf8"));
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript((session) => {
    localStorage.setItem("alowalow.admin.locale", "tk");
    sessionStorage.setItem("alowalow.session.v1", JSON.stringify(session));
  }, fixture.admin);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `http://127.0.0.1:4000${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
  await page.goto("/orders");
  const summary = page.getByTestId(`order-kanban-summary-${fixture.order.id}`);
  await expect(summary).toContainText(`#${fixture.order.number}`);
  await summary.click();
  await expect(page.getByTestId(`order-kanban-card-${fixture.order.id}`)).toContainText("LOCAL CHECKOUT TEST");
  await page.screenshot({ path: info.outputPath("android-order-in-admin.png") });
  await page.getByTestId("orders-view-table").click();
  await expect(page.getByTestId(`order-table-print-${fixture.order.id}`)).toBeVisible();
  expect(errors).toEqual([]);
});
