import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
test.use({ channel: process.env.ANALYTICS_QA_CHANNEL });

test("owner analytics reads real persisted events and orders; admin is denied", async ({
  page,
  request,
}, info) => {
  test.skip(
    !process.env.ANALYTICS_QA_SESSION,
    "Requires local alofood_test analytics-qa.mjs fixture",
  );
  const fixture = JSON.parse(
    await readFile(process.env.ANALYTICS_QA_SESSION!, "utf8"),
  );
  const calls: string[] = [],
    errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript((session) => {
    localStorage.setItem("alowalow.admin.locale", "tr");
    sessionStorage.setItem("alowalow.session.v1", JSON.stringify(session));
    Object.assign(window, {
      analyticsQa: { cls: 0, lcp: 0, interactions: [] as number[] },
    });
    const metrics = (
      window as unknown as {
        analyticsQa: { cls: number; lcp: number; interactions: number[] };
      }
    ).analyticsQa;
    if (
      PerformanceObserver.supportedEntryTypes.includes(
        "largest-contentful-paint",
      )
    )
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) metrics.lcp = entry.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    if (PerformanceObserver.supportedEntryTypes.includes("event")) {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (
            (entry as PerformanceEntry & { interactionId: number })
              .interactionId > 0
          )
            metrics.interactions.push(entry.duration);
        }
      }).observe({
        type: "event",
        buffered: true,
        durationThreshold: 16,
      } as PerformanceObserverInit);
    }
    if (PerformanceObserver.supportedEntryTypes.includes("layout-shift"))
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          };
          if (!shift.hadRecentInput) metrics.cls += shift.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
  }, fixture.owner);
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname + url.search);
    const response = await route.fetch({
      url: `http://127.0.0.1:4017${url.pathname}${url.search}`,
    });
    await route.fulfill({ response });
  });
  await page.goto("/analytics?fromDate=2025-01-01&toDate=2026-12-31");
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  const denied = await request.get(
    "http://127.0.0.1:4017/api/v1/analytics/overview",
    { headers: { Authorization: `Bearer ${fixture.admin.accessToken}` } },
  );
  expect(denied.status()).toBe(403);
  const owner = await request.get(
    "http://127.0.0.1:4017/api/v1/analytics/overview?fromDate=2025-01-01&toDate=2026-12-31",
    { headers: { Authorization: `Bearer ${fixture.owner.accessToken}` } },
  );
  const data = await owner.json();
  expect(data.orders).toMatchObject({
    created: 3,
    accepted: 2,
    cancelled: 1,
    orderedFoodAmount: 120,
  });
  expect(data.engagement.events).toBe(5);
  const started = Date.now();
  await page.getByTestId("analytics-tab-products").click();
  await expect(page.getByTestId("analytics-products")).toContainText(
    "QA Kebab",
  );
  const productInteractionMs = Date.now() - started;
  await page.getByTestId("analytics-tab-locations").click();
  await expect(page.getByTestId("analytics-locations")).toContainText(
    "QA Kopetdag",
  );
  await page.getByTestId("analytics-tab-events").click();
  await expect(
    page.getByTestId("analytics-events").locator("tbody tr"),
  ).toHaveCount(5);
  await page.getByTestId("analytics-tab-overview").click();
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  expect(
    calls.filter((url) => url.startsWith("/api/v1/analytics/overview?")),
  ).toHaveLength(1);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: info.outputPath("real-analytics.png"),
    fullPage: true,
  });
  const metrics = await page.evaluate(() => ({
    ...(window as unknown as { analyticsQa: { cls: number; lcp: number } })
      .analyticsQa,
    resources: performance
      .getEntriesByType("resource")
      .map((r) => r.name)
      .filter((r) => r.endsWith(".js")),
  }));
  await writeFile(
    info.outputPath("performance.json"),
    JSON.stringify({ ...metrics, productInteractionMs, calls }, null, 2),
  );
  await info.attach("analytics-performance", {
    body: JSON.stringify({ ...metrics, productInteractionMs, calls }, null, 2),
    contentType: "application/json",
  });
  expect(errors).toEqual([]);
});
