import { expect, test, type Page } from "@playwright/test";
test.use({ channel: process.env.ANALYTICS_QA_CHANNEL });

const userId = "11111111-1111-4111-8111-111111111111";
const productId = "22222222-2222-4222-8222-222222222222";
const installationId = "33333333-3333-4333-8333-333333333333";
const eventId = "44444444-4444-4444-8444-444444444444";
const allPages = [
  "ORDERS",
  "ACCOUNTING",
  "MARKETING",
  "CATALOG",
  "STAFF",
  "LOGIN_ATTEMPTS",
  "MEAL_CONFIG",
  "COURIER_MAP",
  "COURIER_WORKSPACE",
  "BRANCHES",
  "DELIVERY",
  "NOTIFICATIONS",
  "CONTACTS",
  "APP_VERSIONS",
];
const period = "fromDate=2025-01-01&toDate=2026-12-31";
const overview = {
  periodStart: "2024-12-31T19:00:00Z",
  periodEnd: "2026-12-31T19:00:00Z",
  timeZone: "Asia/Ashgabat",
  source: "CUSTOMER_APP",
  engagement: {
    events: 900,
    installations: 120,
    signedInUsers: 90,
    sessions: 200,
    firstEventAt: "2026-11-29T07:00:00Z",
  },
  orders: {
    created: 84,
    accepted: 80,
    cancelled: 4,
    customers: 65,
    orderedFoodAmount: 12000,
    orderedDeliveryAmount: 2000,
  },
  daily: [
    {
      date: "2026-11-29",
      events: 900,
      installations: 120,
      orders: 80,
      cancelled: 4,
    },
  ],
  orderHours: [{ weekday: 7, hour: 12, orders: 80 }],
  eventTypes: [
    { type: "PRODUCT_TAP", count: 600, sessions: 100 },
    { type: "CART_ADD", count: 200, sessions: 80 },
  ],
  searches: [{ query: "pizza", count: 100 }],
  screens: [{ screen: "home", views: 400 }],
  appVersions: [
    {
      platform: "ANDROID",
      appVersion: "2.0.1+21",
      locale: "tk",
      installations: 120,
      events: 900,
    },
  ],
};

async function setup(page: Page, role = "SUPER_ADMIN") {
  const requests: URL[] = [],
    errors: string[] = [];
  let status = 200,
    empty = false;
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    ({ role, userId }) => {
      localStorage.setItem("alowalow.admin.locale", "tr");
      sessionStorage.setItem(
        "alowalow.session.v1",
        JSON.stringify({
          accessToken: "qa-access",
          refreshToken: "qa-refresh",
          accessExpiresAt: Date.now() + 3600000,
          expiresInSeconds: 3600,
          user: {
            id: userId,
            phone: "+99365123456",
            firstName: "Owner",
            lastName: null,
            role,
          },
        }),
      );
    },
    { role, userId },
  );
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname.replace("/api/v1", "");
    let json: unknown = [];
    if (path.startsWith("/analytics/")) {
      requests.push(url);
      if (status !== 200)
        return route.fulfill({
          status,
          contentType: "application/json",
          body: JSON.stringify({ message: "Denied" }),
        });
    }
    if (path === "/admin-page-access/me")
      json = {
        role,
        allowedPages: allPages,
        expandedPages: allPages,
        availablePages: allPages,
        editable: role === "SUPER_ADMIN",
        version: 1,
      };
    else if (path === "/orders")
      json = { items: [], page: 1, limit: 25, total: 0, totalPages: 0 };
    else if (path.startsWith("/receipt-print-tasks"))
      json = { items: [], pending: 0, needsAttention: 0 };
    else if (path === "/analytics/overview")
      json = empty
        ? {
            ...overview,
            engagement: {
              events: 0,
              installations: 0,
              signedInUsers: 0,
              sessions: 0,
              firstEventAt: null,
            },
            daily: [],
            searches: [],
            screens: [],
            appVersions: [],
            eventTypes: [],
          }
        : overview;
    else if (path === "/analytics/products")
      json = {
        items: empty
          ? []
          : [
              {
                productId,
                name:
                  url.searchParams.get("page") === "2"
                    ? "Pilaf second page"
                    : "Kebab",
                taps: 600,
                views: 400,
                cartAdds: 100,
                favoriteAdds: 30,
                orders: 80,
                quantity: 120,
                orderedLineAmount: 12000,
              },
            ],
        page: Number(url.searchParams.get("page") ?? 1),
        hasMore: url.searchParams.get("page") !== "2",
      };
    else if (path === "/analytics/locations")
      json = {
        items: empty
          ? []
          : [
              {
                welayat: "Ahal",
                district: "Kopetdag",
                address: "Kopetdag test address",
                latitudeCenter: 37.875,
                longitudeCenter: 58.315,
                orders: 80,
                customers: 65,
                orderedFoodAmount: 12000,
                orderedDeliveryAmount: 2000,
              },
            ],
        page: 1,
        hasMore: false,
        gridDegrees: 0.01,
      };
    else if (path === "/analytics/events")
      json = {
        items: empty
          ? []
          : [
              {
                id: eventId,
                eventId,
                installationId,
                sessionId: userId,
                userId: null,
                actorRole: null,
                type: "PRODUCT_TAP",
                schemaVersion: 1,
                platform: "ANDROID",
                appVersion: "2.0.1+21",
                locale: "tk",
                screen: "home",
                productId,
                productName: "Kebab",
                variantId: null,
                variantName: null,
                categoryId: null,
                categoryName: null,
                cafeId: null,
                cafeName: null,
                bannerId: null,
                searchQuery: null,
                quantity: null,
                resultCount: null,
                errorCode: null,
                occurredAt: "2026-11-29T07:00:00Z",
                receivedAt: "2026-11-29T07:00:05Z",
              },
            ],
        nextCursor: url.searchParams.has("cursor") ? null : eventId,
      };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(json),
    });
  });
  return {
    requests,
    errors,
    setStatus: (s: number) => {
      status = s;
    },
    setEmpty: () => {
      empty = true;
    },
  };
}

async function changeLanguage(page: Page, locale: string) {
  const toggle = page.getByTestId("admin-navigation-toggle");
  const drawer = await toggle.isVisible();
  if (drawer) await toggle.click();
  await page.getByTestId(`language-${locale}`).click();
  if (drawer) await page.getByTestId("admin-navigation-close").click();
}

for (const role of [
  "ADMIN",
  "ACCOUNTANT",
  "OPERATOR",
  "COOK",
  "COURIER",
  "CUSTOMER",
]) {
  test(`${role} cannot see or fetch analytics with all page grants`, async ({
    page,
  }) => {
    const state = await setup(page, role);
    await page.goto(`/analytics?${period}`);
    await expect(page.getByTestId("analytics-dashboard")).toHaveCount(0);
    await expect(page.getByTestId("admin-nav-analytics")).toHaveCount(0);
    if (role === "CUSTOMER")
      await expect(page.getByTestId("admin-login")).toBeVisible();
    else await expect.poll(() => page.url().includes("/analytics")).toBe(false);
    expect(state.requests).toEqual([]);
  });
}

test("owner explores reports, server pagination, cache and localized filters", async ({
  page,
}, info) => {
  const state = await setup(page);
  const start = Date.now();
  await page.goto(`/analytics?${period}`);
  await expect(page.getByTestId("analytics-header")).toContainText(
    "Müşteri analitiği",
  );
  await expect(page.getByTestId("analytics-overview")).toContainText("12.000");
  expect(state.requests.map((r) => r.pathname)).toEqual([
    "/api/v1/analytics/overview",
  ]);
  const loaded = Date.now() - start;
  await page.getByTestId("analytics-tab-products").click();
  await expect(page.getByTestId("analytics-products")).toContainText("Kebab");
  await page.getByTestId("analytics-sort-orders").click();
  await expect
    .poll(() => state.requests.at(-1)?.searchParams.get("sort"))
    .toBe("orders");
  await page.getByTestId("analytics-next").click();
  await expect(page.getByTestId("analytics-products")).toContainText(
    "Pilaf second page",
  );
  await expect(page.getByTestId("analytics-next")).toBeDisabled();
  expect(state.requests.at(-1)?.searchParams.get("page")).toBe("2");
  await page.getByTestId("analytics-tab-locations").click();
  await expect(page.getByTestId("analytics-locations")).toContainText(
    "Kopetdag",
  );
  await expect(page.getByTestId("analytics-locations")).toContainText(
    "Kopetdag test address",
  );
  await page.getByTestId("analytics-tab-events").click();
  await expect(page.getByTestId("analytics-events")).toContainText("Misafir");
  await page.getByTestId("analytics-filter-type").selectOption("PRODUCT_TAP");
  await page.getByRole("button", { name: "Filtrele", exact: true }).click();
  await expect
    .poll(() => state.requests.at(-1)?.searchParams.get("type"))
    .toBe("PRODUCT_TAP");
  await page.getByTestId("analytics-events-next").click();
  await expect
    .poll(() => state.requests.at(-1)?.searchParams.get("cursor"))
    .toBe(eventId);
  await page.getByTestId("analytics-events").locator("summary").click();
  await expect(page.getByTestId("analytics-events")).toContainText(
    installationId,
  );
  const before = state.requests.length;
  await page.getByTestId("analytics-filter-userId").fill("invalid");
  await page.getByRole("button", { name: "Filtrele", exact: true }).click();
  await expect(
    page.getByTestId("analytics-events").getByRole("alert"),
  ).toContainText("UUID");
  expect(state.requests).toHaveLength(before);
  await page.getByTestId("analytics-tab-overview").click();
  await expect(page.getByTestId("analytics-overview")).toBeVisible();
  expect(
    state.requests.filter((r) => r.pathname.endsWith("/overview")),
  ).toHaveLength(1);
  await page.getByTestId("analytics-from").fill("2025-02-01");
  const requestCount = state.requests.length;
  await changeLanguage(page, "tk");
  await expect(page.getByTestId("analytics-header")).toContainText(
    "Müşderileriň seljermesi",
  );
  await expect(page.getByTestId("analytics-from")).toHaveValue("2025-02-01");
  expect(state.requests).toHaveLength(requestCount);
  await changeLanguage(page, "tr");
  await page.getByTestId("analytics-source").selectOption("STAFF_PHONE");
  await page.getByTestId("analytics-apply").click();
  await expect
    .poll(() => state.requests.at(-1)?.searchParams.get("source"))
    .toBe("STAFF_PHONE");
  await expect(page).toHaveURL(/fromDate=2025-02-01/);
  await page.getByTestId("analytics-refresh").click();
  await expect
    .poll(
      () =>
        state.requests.filter(
          (r) => r.searchParams.get("source") === "STAFF_PHONE",
        ).length,
    )
    .toBe(2);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: info.outputPath("analytics.png"),
    fullPage: true,
  });
  await info.attach("analytics-metrics", {
    body: JSON.stringify({
      firstViewMs: loaded,
      requests: state.requests.map((r) => r.pathname + r.search),
    }),
    contentType: "application/json",
  });
  expect(state.errors).toEqual([]);
});

test("owner sees safe errors, retries and authoritative orders without telemetry", async ({
  page,
}) => {
  const state = await setup(page);
  state.setStatus(403);
  await page.goto(`/analytics?${period}`);
  await expect(page.getByTestId("analytics-error")).toContainText(
    "yalnızca baş yönetici",
  );
  expect(state.requests).toHaveLength(1);
  state.setStatus(404);
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByTestId("analytics-error")).toContainText(
    "Backend güncellenmelidir",
  );
  state.setStatus(200);
  state.setEmpty();
  await page.getByRole("button", { name: "Tekrar dene" }).click();
  await expect(page.getByTestId("analytics-overview")).toContainText(
    "12.000",
  );
  await page.goto("/analytics?fromDate=2026-02-30&toDate=2026-02-01");
  await expect(page.getByRole("alert")).toContainText("Geçerli tarihleri");
  await expect(page.getByTestId("analytics-overview")).toHaveCount(0);
});
