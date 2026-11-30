import { writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
const orderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const lagmanId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const fixtureOrder = {
  deliveryWindowStartAt: "2026-11-29T13:00:00.000Z",
  deliveryWindowEndAt: "2026-11-29T14:00:00.000Z",
  preparationStartsAt: "2026-11-29T12:10:00.000Z",
  isPreparationPending: true,
  isDeliveryWindowPending: true,
  id: orderId,
  number: 42,
  customerId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  addressId: null,
  branchId: null,
  cookId: null,
  courierId: "99999999-9999-4999-8999-999999999999",
  promoCodeId: null,
  deliveryEtrapId: 1,
  status: "COOKING",
  source: "STAFF_PHONE",
  paymentMethod: "CASH",
  subtotal: 30,
  discount: 0,
  deliveryFee: 10,
  total: 40,
  loyaltyPointsEarned: 0,
  loyaltyPointsSpent: 0,
  address: "Ашхабад, дом 7",
  addressLocationStatus: "MANUAL_UNVERIFIED",
  latitude: null,
  longitude: null,
  addressLandmark: null,
  entrance: null,
  floor: null,
  apartment: null,
  deliveryWelayatName: "Ашхабад",
  deliveryEtrapName: "Центр",
  branchName: "Главный филиал",
  branchAddress: null,
  branchLatitude: null,
  branchLongitude: null,
  branchDistanceMeters: null,
  customerNote: null,
  cancellationReason: null,
  version: 1,
  createdAt: "2026-10-04T08:00:00.000Z",
  updatedAt: "2026-10-04T08:00:00.000Z",
  assignedAt: null,
  deliveredAt: null,
  completedAt: null,
  packingConfirmedAt: null,
  customer: {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    phone: "+99365123456",
    firstName: "Клиент",
    lastName: null,
  },
  cook: null,
  courier: null,
  items: [
    {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      orderId,
      productId: lagmanId,
      productVariantId: null,
      productName: "Лагман",
      variantName: null,
      preparationMinutes: 15,
      loyaltyPoints: 0,
      productImageUrl: null,
      unitPrice: 30,
      quantity: 1,
      lineTotal: 30,
    },
  ],
  gifts: [],
  rating: null,
  cashSettlement: null,
  savedAddress: null,
  transitions: [],
};

async function setup(page: Page, exactTime = true) {
  await page.addInitScript(() => {
    localStorage.setItem("alowalow.admin.locale", "tk");
    sessionStorage.setItem("alowalow.session.v1", JSON.stringify({ accessToken: "local-qa", refreshToken: "local-refresh", accessExpiresAt: Date.now() + 3600000, expiresInSeconds: 3600, user: { id: "ffffffff-ffff-4fff-8fff-ffffffffffff", role: "ADMIN", phone: "+99365111111", firstName: "QA", lastName: null } }));
    Object.assign(window, { scheduleMetrics: { lcp: 0, cls: 0, maxEventMs: 0 } });
    const metrics = (window as unknown as { scheduleMetrics: { lcp: number; cls: number; maxEventMs: number } }).scheduleMetrics;
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) { const event = entry as PerformanceEntry & { interactionId: number }; if (event.interactionId) metrics.maxEventMs = Math.max(metrics.maxEventMs, event.duration); } }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) metrics.lcp = entry.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) { const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number }; if (!shift.hadRecentInput) metrics.cls += shift.value; } }).observe({ type: "layout-shift", buffered: true });
  });
  const calls: string[] = [], creates: Record<string, unknown>[] = [], quotes: Record<string, unknown>[] = [];
  let ready = false;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, ""); calls.push(path);
    let json: unknown = [];
    if (path === "/admin-page-access/me") json = { role: "ADMIN", allowedPages: ["ORDERS"], availablePages: ["ORDERS"], expandedPages: [], version: 1, editable: false };
    else if (path === "/orders") json = { items: [{ ...fixtureOrder, isPreparationPending: !ready }], page: 1, limit: 100, total: 1, pages: 1 };
    else if (path.startsWith("/orders/") && path === `/orders/${orderId}`) json = fixtureOrder;
    else if (path.startsWith("/receipt-print-tasks")) json = { consumerMode: "DIRECT_AGENT", items: [], pending: 0, needsAttention: 0 };
    else if (path === "/orders/delivery-slots") json = { serverTime: "2026-11-29T04:00:00Z", timezone: "Asia/Ashgabat", slotMinutes: 60, preparationLeadMinutes: 50, slots: [
      { deliveryWindowStartAt: "2026-11-29T04:00:00Z", deliveryWindowEndAt: "2026-11-29T05:00:00Z", preparationStartsAt: "2026-11-29T03:59:00Z" },
      { deliveryWindowStartAt: "2026-11-29T05:00:00Z", deliveryWindowEndAt: "2026-11-29T06:00:00Z", preparationStartsAt: "2026-11-29T04:00:01Z" },
      { deliveryWindowStartAt: fixtureOrder.deliveryWindowStartAt, deliveryWindowEndAt: fixtureOrder.deliveryWindowEndAt, preparationStartsAt: fixtureOrder.preparationStartsAt },
    ].map((slot) => exactTime ? { ...slot, scheduledDeliveryAt: slot.deliveryWindowStartAt } : slot) };
    else if (path === "/catalog/admin/products") json = [{ id: lagmanId, name: "Lagman", slug: "lagman", description: "", isActive: true, pricingType: "FIXED", price: 30, minPrice: 30, variants: [], categoryId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", category: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Tagamlar", sortOrder: 1, isActive: true }, displayImageUrl: null }];
    else if (path === "/orders/assisted/customers") json = { items: [] };
    else if (path === "/delivery/config") json = { distancePricingEnabled: false, welayats: [] };
    else if (path === "/delivery/tariff-quote" || path === "/delivery/quote") json = { fee: 10, tariff: "DAY", etrap: null, validUntil: null };
    else if (path === "/orders/quote") { quotes.push(route.request().postDataJSON() as Record<string, unknown>); json = { subtotal: 30, discount: 0, discountedSubtotal: 30, deliveryFee: 25, total: 55 }; }
    else if (path === "/orders/assisted") { creates.push(route.request().postDataJSON() as Record<string, unknown>); json = { ...fixtureOrder, number: 72, total: 55 }; }
    await route.fulfill({ json, status: path === "/orders/assisted" ? 201 : 200 });
  });
  return { calls, creates, quotes, startPreparation: () => { ready = true; } };
}

test("planned order shows a single Ashgabat hour and printing before preparation while packing stays guarded", async ({ page }, info) => {
  const api = await setup(page); const errors: string[] = []; page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/orders");
  const summary = page.getByTestId(`order-kanban-summary-${orderId}`);
  await expect(summary).toContainText("Planly sargyt");
  await summary.evaluate((element) => element.addEventListener("click", () => {
    const started = performance.now();
    requestAnimationFrame(() => requestAnimationFrame(() => element.setAttribute("data-qa-expand-paint-ms", String(performance.now() - started))));
  }, { once: true }));
  const began = Date.now(); await summary.click();
  await expect(page.getByTestId(`order-delivery-window-${orderId}`)).toContainText("18:00");
  await expect(page.getByTestId(`order-delivery-window-${orderId}`)).not.toContainText("19:00");
  await expect(page.getByTestId(`order-delivery-window-${orderId}`)).not.toContainText("17:10");
  const expandMs = Date.now() - began;
  await expect.poll(() => summary.getAttribute("data-qa-expand-paint-ms")).not.toBeNull();
  const expandPaintMs = Number(await summary.getAttribute("data-qa-expand-paint-ms"));
  for (const name of ["order-confirm-packing", "order-kanban-complete"]) await expect(page.getByTestId(`${name}-${orderId}`)).toHaveCount(0);
  await expect(page.getByTestId(`order-kanban-print-${orderId}`)).toBeVisible();
  await page.screenshot({ path: info.outputPath("scheduled-order.png") });
  api.startPreparation();
  await page.getByRole("button", { name: "Täzelemek", exact: true }).click();
  await expect(page.getByTestId(`order-confirm-packing-${orderId}`)).toBeVisible();
  await expect(page.getByTestId(`order-kanban-complete-${orderId}`)).toHaveCount(0);
  await page.getByTestId("orders-view-table").click();
  await expect(page.getByTestId(`order-delivery-window-${orderId}`)).toContainText("18:00");
  await expect(page.getByTestId(`order-delivery-window-${orderId}`)).not.toContainText("19:00");
  expect(errors).toEqual([]);
  const metrics = await page.evaluate(() => (window as unknown as { scheduleMetrics: unknown }).scheduleMetrics);
  const report = JSON.stringify({ metrics, expandMs, expandPaintMs, requests: api.calls });
  await writeFile(info.outputPath("scheduled-performance.json"), report);
  await info.attach("scheduled-performance.json", { body: report, contentType: "application/json" });
});

for (const exactTime of [true, false]) test(`phone checkout submits one hour with ${exactTime ? 'exact-time API' : 'legacy API compatibility'} despite a wrong browser clock`, async ({ page }) => {
  await page.clock.install({ time: new Date("2040-01-01T00:00:00Z") });
  const api = await setup(page, exactTime);
  await page.goto("/orders/new");
  await page.getByTestId(`assisted-product-plus-${lagmanId}`).click();
  await page.getByTestId("assisted-order-submit").click();
  const selector = page.getByTestId("assisted-delivery-window");
  await expect(selector).toBeVisible();
  await expect(selector.locator('option[value="2026-11-29T04:00:00Z"]')).toHaveCount(0);
  await page.clock.runFor(1500);
  await expect(selector.locator('option[value="2026-11-29T05:00:00Z"]')).toHaveCount(0);
  await selector.selectOption(fixtureOrder.deliveryWindowStartAt);
  await expect(selector.locator(`option[value="${fixtureOrder.deliveryWindowStartAt}"]`)).toHaveText("Şu gün, 18:00");
  await expect.poll(() => api.quotes.length).toBe(1);
  const selection = exactTime ? { scheduledDeliveryAt: fixtureOrder.deliveryWindowStartAt } : { deliveryWindowStartAt: fixtureOrder.deliveryWindowStartAt, deliveryWindowEndAt: fixtureOrder.deliveryWindowEndAt };
  expect(api.quotes[0]).toMatchObject(selection);
  if (exactTime) expect(api.quotes[0]).not.toHaveProperty("deliveryWindowStartAt");
  await page.getByTestId("assisted-order-phone").fill("+99365112233");
  await page.getByTestId("assisted-order-address").fill("LOCAL TEST — salgy 7");
  await page.getByTestId("assisted-order-submit").click();
  await page.getByTestId("assisted-order-submit").click();
  await expect(page.getByTestId("assisted-order-success-another")).toBeVisible();
  expect(api.creates).toHaveLength(1);
  expect(api.creates[0]).toMatchObject(selection);
  if (exactTime) expect(api.creates[0]).not.toHaveProperty("deliveryWindowStartAt");
  expect(api.creates[0]).not.toHaveProperty("preparationStartsAt");
  const reads = api.calls.filter((path) => path === "/orders/delivery-slots").length;
  expect(reads).toBe(1);
  await page.clock.runFor(60000);
  expect(api.calls.filter((path) => path === "/orders/delivery-slots")).toHaveLength(reads);
});
