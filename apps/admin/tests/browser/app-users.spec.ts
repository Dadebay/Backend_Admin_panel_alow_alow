import { expect, test, type Page } from "@playwright/test";

test.use({ channel: process.env.ANALYTICS_QA_CHANNEL });
const counts = {
  registered: 1000,
  activeToday: 123,
  active7Days: 230,
  active30Days: 470,
};
const fixture = {
  asOf: "2026-12-02T05:30:00Z",
  timeZone: "Asia/Ashgabat",
  todayStart: "2026-12-01T19:00:00Z",
  last7DaysStart: "2026-11-25T19:00:00Z",
  last30DaysStart: "2026-11-02T19:00:00Z",
  totals: counts,
  platforms: [
    {
      platform: "ANDROID",
      registered: 720,
      activeToday: 70,
      active7Days: 150,
      active30Days: 300,
    },
    {
      platform: "IOS",
      registered: 230,
      activeToday: 40,
      active7Days: 60,
      active30Days: 140,
    },
    {
      platform: "UNKNOWN",
      registered: 50,
      activeToday: 13,
      active7Days: 20,
      active30Days: 30,
    },
  ],
};

async function setup(page: Page, role = "SUPER_ADMIN") {
  await page.addInitScript((role) => {
    localStorage.setItem("alowalow.admin.locale", "tr");
    sessionStorage.setItem(
      "alowalow.session.v1",
      JSON.stringify({
        accessToken: "qa-access",
        refreshToken: "qa-refresh",
        accessExpiresAt: Date.now() + 3_600_000,
        expiresInSeconds: 3600,
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          phone: "+99365123456",
          role,
          firstName: "Owner",
          lastName: null,
        },
      }),
    );
  }, role);
  let requests = 0,
    status = 200,
    zero = false;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/v1", "");
    let data: unknown = [];
    if (path === "/analytics/users") {
      requests++;
      if (status !== 200)
        return route.fulfill({ status, json: { message: "Unavailable" } });
      data = zero
        ? {
            ...fixture,
            totals: {
              registered: 0,
              activeToday: 0,
              active7Days: 0,
              active30Days: 0,
            },
            platforms: fixture.platforms.map((row) => ({
              ...row,
              registered: 0,
              activeToday: 0,
              active7Days: 0,
              active30Days: 0,
            })),
          }
        : fixture;
      const fromDate = new URL(route.request().url()).searchParams.get("fromDate");
      if (fromDate) {
        const snapshot = data as typeof fixture;
        data = {
          ...snapshot,
          periodStart: new Date(`${fromDate}T00:00:00+05:00`).toISOString(),
          totals: { ...snapshot.totals, activeInPeriod: snapshot.totals.active30Days },
          platforms: snapshot.platforms.map((row) => ({ ...row, activeInPeriod: row.active30Days })),
        };
      }
    } else if (path === "/admin-page-access/me")
      data = {
        role,
        allowedPages: ["ORDERS"],
        availablePages: ["ORDERS"],
        expandedPages: [],
        version: 1,
        editable: false,
      };
    else if (path === "/analytics/events")
      data = { items: [], nextCursor: null };
    else if (path === "/orders")
      data = { items: [], page: 1, limit: 25, total: 0, totalPages: 0 };
    else if (path.startsWith("/receipt-print-tasks"))
      data = { items: [], pending: 0, needsAttention: 0 };
    await route.fulfill({ json: data });
  });
  return {
    requests: () => requests,
    fail: () => {
      status = 404;
    },
    recover: () => {
      status = 200;
    },
    empty: () => {
      zero = true;
    },
  };
}

test("users tab shows people and platform activity independently of order date filters", async ({
  page,
}) => {
  await page.clock.install();
  const state = await setup(page);
  await page.goto("/analytics?tab=users&fromDate=invalid&source=CUSTOMER_APP");
  await expect(page.getByTestId("analytics-tab-users")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByTestId("analytics-from")).toHaveCount(0);
  await expect(page.getByTestId("app-users-registered")).toHaveText("1.000");
  await expect(page.getByTestId("app-users-ANDROID-registered")).toHaveText(
    "720",
  );
  await expect(page.getByTestId("app-users-IOS-registered")).toHaveText("230");
  await expect(page.getByTestId("app-users-UNKNOWN-registered")).toHaveText(
    "50",
  );
  await expect(page.getByTestId("app-users-activeInPeriod")).toHaveText("470");
  await expect(page.getByTestId("app-users-as-of")).toContainText("10:30:00");
  const initialRequests = state.requests();
  // Development StrictMode can cancel/restart the initial fetch. The built
  // production route must issue exactly one request.
  expect(initialRequests).toBeGreaterThanOrEqual(1);
  expect(initialRequests).toBeLessThanOrEqual(2);
  if (process.env.ADMIN_QA_PRODUCTION === "1") expect(initialRequests).toBe(1);
  await page.getByTestId("analytics-refresh").click();
  await expect.poll(state.requests).toBe(initialRequests + 1);
  for (const width of [1440, 834, 390]) {
    await page.setViewportSize({ width, height: 1100 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(page.getByTestId("app-users-IOS-registered")).toBeAttached();
  }
  state.empty();
  await page.clock.fastForward(30_000);
  await expect.poll(state.requests).toBe(initialRequests + 2);
  await expect(page.getByTestId("app-users-registered")).toHaveText("0");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await page.clock.fastForward(60_000);
  expect(state.requests()).toBe(initialRequests + 2);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await expect.poll(state.requests).toBe(initialRequests + 3);
  await page.getByTestId("analytics-tab-events").click();
  await expect(page.getByTestId("app-users")).toHaveCount(0);
  await page.clock.fastForward(60_000);
  expect(state.requests()).toBe(initialRequests + 3);
});

test("user presets and a custom date submit validated period queries", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-02T05:30:00Z") });
  const state = await setup(page);
  await page.goto("/analytics?tab=users");
  await expect(page.getByTestId("app-users-registered")).toHaveText("1.000");
  for (const [preset, date] of [["sixMonths", "2026-06-02"], ["year", "2025-12-02"], ["twoYears", "2024-12-02"]]) {
    const request = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith("/analytics/users") && new URL(request.url()).searchParams.get("fromDate") === date);
    await page.getByTestId(`app-users-preset-${preset}`).click();
    await request;
    await expect(page.getByTestId(`app-users-preset-${preset}`)).toHaveAttribute("aria-pressed", "true");
  }
  await page.getByTestId("app-users-since").fill("2026-01-01");
  const applied = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith("/analytics/users") && new URL(request.url()).searchParams.get("fromDate") === "2026-01-01");
  await page.locator('.app-users-custom button[type="submit"]').click();
  await applied;
  await page.getByTestId("app-users-since").fill("2099-01-01");
  await expect(page.locator('.app-users-custom button[type="submit"]')).toBeDisabled();
  expect(state.requests()).toBe(5);
});

test("empty counts and recoverable errors remain explicit", async ({
  page,
}) => {
  const state = await setup(page);
  state.fail();
  await page.goto("/analytics?tab=users");
  await expect(
    page.getByRole("alert").filter({ hasText: "İstatistikler yenilenemedi" }),
  ).toBeVisible();
  await expect(page.getByTestId("app-users-registered")).toHaveCount(0);
  state.recover();
  state.empty();
  await page.getByTestId("analytics-refresh").click();
  await expect(page.getByTestId("app-users-registered")).toHaveText("0");
  await expect(page.getByTestId("app-users-IOS-registered")).toHaveText("0");
});

for (const role of ["ADMIN", "OPERATOR", "CUSTOMER"]) {
  test(`${role} never fetches owner statistics`, async ({ page }) => {
    const state = await setup(page, role);
    await page.goto("/analytics?tab=users");
    await expect(page.getByTestId("app-users")).toHaveCount(0);
    expect(state.requests()).toBe(0);
  });
}
