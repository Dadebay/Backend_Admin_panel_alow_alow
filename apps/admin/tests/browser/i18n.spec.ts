import { expect, test, type Page } from "@playwright/test";

async function mockWorkspace(page: Page, locale = "tk") {
  await page.addInitScript((language) => {
    localStorage.setItem("alowalow.admin.locale", language);
    sessionStorage.setItem("alowalow.session.v1", JSON.stringify({
      accessToken: "local-test", refreshToken: "local-refresh", expiresInSeconds: 3600,
      accessExpiresAt: Date.now() + 3_600_000,
      user: { id: "44444444-4444-4444-8444-444444444444", phone: "+99365123456", firstName: "Aman", lastName: null, role: "ADMIN" },
    }));
  }, locale);
  let orderReads = 0;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "");
    let json: unknown = [];
    if (path === "/admin-page-access/me") json = { role: "ADMIN", allowedPages: ["ORDERS", "STAFF", "CATALOG", "DELIVERY"], availablePages: ["ORDERS", "STAFF", "CATALOG", "DELIVERY"], expandedPages: [], editable: false, version: 1 };
    else if (path === "/receipt-print-tasks" || path === "/receipt-print-tasks/history") json = { items: [], pending: 0, needsAttention: 0 };
    else if (path === "/orders") { orderReads += 1; json = { items: [], page: 1, limit: 25, total: 0, totalPages: 0 }; }
    else if (path === "/catalog/admin/products/page") json = { items: [], page: 1, pageSize: 40, total: 0, totalPages: 0 };
    else if (path === "/catalog/admin/receipt-print-settings") json = { mainCopies: 2, mainPrinterId: null, mainPrinterIp: null, mainPrinter: null, updatedAt: new Date().toISOString() };
    else if (path === "/delivery/admin/config") json = { mapPricingEnabled: false, distancePricingEnabled: true, dayPricePerKilometer: 5, nightPricePerKilometer: 6, distancePriceTiers: [], fallbackPrice: 15, fallbackFreeDeliveryThreshold: null, fallbackNightPrice: 25, fallbackNightFreeDeliveryThreshold: null, nightTariffEnabled: false, nightStartsAt: "23:00", nightEndsAt: "07:00", version: 1, timeZone: "Asia/Ashgabat", welayats: [] };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(json) });
  });
  return { orderReads: () => orderReads };
}

async function changeLanguage(page: Page, locale: string) {
  const toggle = page.getByTestId("admin-navigation-toggle");
  const drawer = await toggle.isVisible();
  if (drawer) await toggle.click();
  await page.getByTestId(`language-${locale}`).click();
  if (drawer) await page.getByTestId("admin-navigation-close").click();
}

async function expectNoRussianUi(page: Page) {
  await expect.poll(async () => (await page.locator("body").innerText()).match(/[А-Яа-яЁё][А-Яа-яЁё\s,.…:«»—–-]*/gu) ?? []).toEqual([]);
  const attributes = await page.locator("[placeholder], [title], [aria-label]").evaluateAll((elements) => elements.flatMap((el) => [el.getAttribute("placeholder"), el.getAttribute("title"), el.getAttribute("aria-label")]).filter(Boolean));
  expect(attributes.filter((text) => /[А-Яа-яЁё]/u.test(text ?? "") && text !== "Русский")).toEqual([]);
}

test("orders switch all labels and filters without clearing the search draft", async ({ page }, testInfo) => {
  const requests = await mockWorkspace(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/orders");
  await expect(page.getByTestId("orders-header")).toContainText("Sargytlar");
  await expect(page).toHaveTitle("A7-tagam — eltip bermegi dolandyrmak");
  await expectNoRussianUi(page);
  await testInfo.attach("initial-turkmen-orders", { body: await page.screenshot(), contentType: "image/png" });
  const readsBeforeSwitch = requests.orderReads();
  await page.getByTestId("orders-search-input").fill("Aman 123");
  const switchStarted = Date.now();
  await changeLanguage(page, "tr");
  await expect(page.getByTestId("orders-header")).toContainText("Siparişler");
  await expect(page).toHaveTitle("A7-tagam — teslimat yönetimi");
  await expect(page.getByTestId("orders-search-input")).toHaveValue("Aman 123");
  expect(requests.orderReads()).toBe(readsBeforeSwitch);
  await testInfo.attach("language-switch-metrics", { body: JSON.stringify({ milliseconds: Date.now() - switchStarted, additionalOrderRequests: requests.orderReads() - readsBeforeSwitch }), contentType: "application/json" });
  await expectNoRussianUi(page);
  await page.getByTestId("orders-view-table").click();
  await expectNoRussianUi(page);
  await changeLanguage(page, "ru");
  await expect(page.getByTestId("orders-header")).toContainText("Заказы");
  await expect(page).toHaveTitle("A7-tagam — управление доставкой");
  await changeLanguage(page, "tk");
  await expectNoRussianUi(page);
  await page.reload();
  await expect(page.getByTestId("orders-header")).toContainText("Sargytlar");
  expect(errors).toEqual([]);
});

for (const locale of ["tk", "tr"]) {
  test(`${locale} lazy catalog, staff and delivery screens contain no Russian UI`, async ({ page }) => {
    await mockWorkspace(page, locale);
    for (const path of ["/catalog", "/staff", "/delivery"]) {
      await page.goto(path);
      await expect(page.getByTestId(`language-${locale}`)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("main h2, main h1").first()).toBeVisible();
      await expectNoRussianUi(page);
    }
  });
}
