import { expect, test, type Page } from "@playwright/test";

test.use({ channel: process.env.ANALYTICS_QA_CHANNEL });
const id = "33333333-3333-4333-8333-333333333333";
const now = "2026-12-02T05:30:00Z";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP49/35fwAJrwPcl3fl5wAAAABJRU5ErkJggg==", "base64");

async function setup(page: Page) {
  const requests: URL[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("alowalow.admin.locale", "tr");
    sessionStorage.setItem("alowalow.session.v1", JSON.stringify({
      accessToken: "qa-access", refreshToken: "qa-refresh", expiresInSeconds: 3600,
      accessExpiresAt: Date.now() + 3_600_000,
      user: { id: "11111111-1111-4111-8111-111111111111", phone: "+99365123456", role: "SUPER_ADMIN", firstName: "Owner", lastName: null },
    }));
  });
  const gift = { id, name: "Unused gift", description: "Details", imageUrl: `/api/v1/media/${id}.webp`, pointsCost: 10, stock: 5, sortOrder: 0, isActive: true, version: 1, createdAt: now, updatedAt: now };
  let deleted = false;
  await page.route("**/tile/**", (route) => route.fulfill({ contentType: "image/png", body: png }));
  await page.route("**/styles/alowalow/**", (route) => route.fulfill({ contentType: "image/png", body: png }));
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url()), path = url.pathname.replace("/api/v1", "");
    requests.push(url);
    let data: unknown = [];
    if (path === "/admin-page-access/me") data = { role: "SUPER_ADMIN", allowedPages: ["ORDERS", "CATALOG", "COURIER_MAP", "DRINK_SALES"], availablePages: ["ORDERS", "CATALOG", "COURIER_MAP", "DRINK_SALES"], expandedPages: [], version: 1, editable: true };
    else if (path === "/orders") data = { items: [], page: 1, limit: 25, total: 0, totalPages: 0 };
    else if (path.startsWith("/receipt-print-tasks")) data = { items: [], pending: 0, needsAttention: 0 };
    else if (path === "/catalog/admin/products/page") data = { items: [], page: 1, pageSize: 40, total: 0, totalPages: 0 };
    else if (path === "/catalog/admin/receipt-print-settings") data = { mainCopies: 1, mainPrinterId: null, mainPrinterIp: null, mainPrinter: null, updatedAt: now };
    else if (path === "/loyalty/admin/gifts") data = deleted ? [] : [gift];
    else if (path === `/loyalty/admin/gifts/${id}`) {
      deleted = true;
      return route.fulfill({ status: 204 });
    } else if (path.startsWith("/media/")) return route.fulfill({ contentType: "image/png", body: png });
    else if (path === "/tracking/dispatch") data = { generatedAt: now, branches: [], couriers: [] };
    else if (path === "/tracking/courier-stats") data = {
      fromDate: url.searchParams.get("fromDate"), toDate: url.searchParams.get("toDate"),
      couriers: [{ courierId: id, firstName: "Aman", lastName: null, phone: "+99365123456", orders: 3, deliveryAmount: 45, foodAmount: 150 }],
      totalOrders: 3, totalDeliveryAmount: 45,
    };
    else if (path === "/accounting/drink-sales") data = {
      fromDate: url.searchParams.get("fromDate"), toDate: url.searchParams.get("toDate"),
      fromTime: url.searchParams.get("fromTime") ?? "00:00", toTime: url.searchParams.get("toTime") ?? "24:00", branchId: null,
      totals: { quantity: 3, amount: 21, orders: 2 },
      products: [{ productId: id, name: "Pepsi", categoryName: "Drinks", quantity: 3, amount: 21 }],
      days: [{ date: "2026-12-01", quantity: 3, amount: 21 }],
    };
    else if (path === "/analytics/locations") data = {
      items: [{ welayat: "Ahal", district: "Kopetdag", address: url.searchParams.get("limit") === "100" ? "First map point" : "Selected distant address", latitudeCenter: url.searchParams.get("limit") === "100" ? 37.965 : 38.125, longitudeCenter: 58.335, orders: 3, customers: 2, orderedFoodAmount: 150, orderedDeliveryAmount: 45 }],
      page: 1, hasMore: false, gridDegrees: 0.01,
    };
    await route.fulfill({ json: data });
  });
  return { requests, errors, deleted: () => deleted };
}

test("gift view, edit modal and confirmed delete refresh the gift list", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/catalog");
  await page.getByTestId("catalog-tab-gifts").click();
  await page.getByTestId(`gift-view-${id}`).click();
  await expect(page.getByTestId("gift-view-dialog")).toContainText("Unused gift");
  await page.getByTestId("gift-view-close").click();
  await page.getByTestId(`gift-edit-${id}`).click();
  await expect(page.getByTestId("gift-name")).toHaveValue("Unused gift");
  await page.getByTestId("gift-form-close").click();
  await page.getByTestId(`gift-delete-${id}`).click();
  expect(state.deleted()).toBe(false);
  await page.getByTestId("gift-delete-confirm").click();
  await expect(page.getByTestId(`gift-delete-${id}`)).toHaveCount(0);
  expect(state.deleted()).toBe(true);
  expect(state.errors).toEqual([]);
});

test("courier ranking custom dates validate and reach the report API", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/couriers/map");
  await page.getByTestId("dispatch-tab-ranking").click();
  await expect(page.getByTestId("courier-ranking-orders")).toHaveText("3");
  await page.getByTestId("courier-ranking-custom-toggle").click();
  const form = page.getByTestId("courier-ranking-custom-form");
  await form.locator('input[type="date"]').nth(0).fill("2026-01-01");
  await form.locator('input[type="date"]').nth(1).fill("2026-12-01");
  await form.getByRole("button", { name: /Göster|Uygula|Görkez|Показ/ }).click();
  await expect.poll(() => state.requests.filter((url) => url.pathname.endsWith("/courier-stats")).at(-1)?.searchParams.get("fromDate")).toBe("2026-01-01");
  await expect(page.getByTestId("courier-ranking-delivery")).toContainText("45");
  expect(state.errors).toEqual([]);
});

test("drink sales custom dates and clock use validated report filters", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/drink-sales");
  await expect(page.getByText("Pepsi", { exact: true }).first()).toBeVisible();
  await page.getByTestId("drink-sales-custom-toggle").click();
  const form = page.getByTestId("drink-sales-form");
  await form.locator('input[type="date"]').nth(0).fill("2026-12-01");
  await form.locator('input[type="date"]').nth(1).fill("2026-12-01");
  await page.getByTestId("drink-sales-apply").click();
  await expect(page).toHaveURL(/fromDate=2026-12-01/);
  await page.getByTestId("drink-sales-time-toggle").click();
  const clock = page.getByTestId("drink-sales-time-form");
  await clock.locator('input[type="time"]').nth(0).fill("10:00");
  await clock.locator('input[type="time"]').nth(1).fill("11:00");
  await clock.locator('button[type="submit"]').click();
  await expect.poll(() => state.requests.filter((url) => url.pathname.endsWith("/drink-sales")).at(-1)?.searchParams.get("toTime")).toBe("11:00");
  expect(state.errors).toEqual([]);
});

test("show on map retains a selected address outside the first map page", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/analytics?tab=locations");
  await page.getByTestId("analytics-show-on-map").click();
  await expect(page.getByTestId("analytics-locations-map")).toBeVisible();
  await expect(page.locator(".analytics-bubble.is-selected")).toHaveCount(1);
  await expect(page.locator(".analytics-bubble")).toHaveCount(2);
  expect(state.errors).toEqual([]);
});
