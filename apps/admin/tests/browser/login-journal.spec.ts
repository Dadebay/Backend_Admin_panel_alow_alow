import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "America/New_York" });

const attemptId = "11111111-1111-4111-8111-111111111111";
async function mockJournal(page: Page, role = "SUPER_ADMIN") {
  await page.addInitScript((role) => {
    localStorage.setItem("alowalow.admin.locale", "tk");
    localStorage.removeItem("admin:sidebar-collapsed");
    sessionStorage.setItem(
      "alowalow.session.v1",
      JSON.stringify({
        accessToken: "test-token",
        refreshToken: "test-refresh",
        expiresInSeconds: 3600,
        accessExpiresAt: Date.now() + 3_600_000,
        user: {
          id: "44444444-4444-4444-8444-444444444444",
          role,
          phone: "+99365123456",
          firstName: "Aman",
          lastName: null,
        },
      }),
    );
  }, role);
  const otpExpiresAt = new Date(Date.now() + 300_000).toISOString();
  let reveals = 0;
  let lastFrom: string | null = null;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      /^\/api\/v1/,
      "",
    );
    let json: unknown = [];
    if (path === "/admin-page-access/me")
      json = {
        role,
        allowedPages: ["LOGIN_ATTEMPTS", "ORDERS", "DELIVERY", "STAFF"],
        availablePages: [],
        expandedPages: [],
        editable: role === "SUPER_ADMIN",
        version: 1,
      };
    if (path === "/receipt-print-tasks")
      json = { items: [], pending: 0, needsAttention: 0 };
    if (path === "/staff/customer-counts")
      json = {
        registered: 2110,
        assistedOnly: 26,
        totalCustomerAccounts: 2136,
      };
    if (path === "/staff/login-attempts") {
      lastFrom = new URL(route.request().url()).searchParams.get("from");
      json = {
        items: [
          {
            id: attemptId,
            phone: "+99365123456",
            status: "REQUESTED",
            installationId: null,
            deviceName: null,
            platform: null,
            appVersion: null,
            createdAt: "2026-11-29T20:30:00.000Z",
            verifiedAt: null,
            ...(role === "SUPER_ADMIN"
              ? {
                  otpCode:
                    Date.now() < Date.parse(otpExpiresAt) ? "246810" : null,
                  otpExpiresAt,
                }
              : {}),
            user: null,
          },
        ],
        page: 1,
        limit: 25,
        total: 12,
        summary: { total: 12, verified: 7, failed: 0, requestedOrExpired: 5 },
      };
    }
    if (path === `/staff/login-attempts/${attemptId}/otp`) {
      reveals += 1;
      json = {
        code: "246810",
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      };
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(json),
    });
  });
  return { reveals: () => reveals, lastFrom: () => lastFrom };
}

test("six cards fit one desktop row and sidebar names stay on one line", async ({
  page,
}) => {
  await mockJournal(page);
  await page.goto("/login-attempts");
  const metrics = page
    .getByTestId("login-attempt-metrics")
    .locator(".stat-card");
  await expect(metrics).toHaveCount(6);
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    const tops = await metrics.evaluateAll((cards) =>
      cards.map((card) => Math.round(card.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(1);
    const labels = await page
      .locator(".main-nav .nav-label")
      .evaluateAll((labels) =>
        labels.map((label) => {
          const range = document.createRange();
          range.selectNodeContents(label);
          return {
            lines: new Set(
              Array.from(range.getClientRects(), (rect) =>
                Math.round(rect.top),
              ),
            ).size,
            whitespace: getComputedStyle(label).whiteSpace,
            overflow: getComputedStyle(label).textOverflow,
            title: label.closest("a")?.title,
          };
        }),
      );
    for (const label of labels) {
      expect(label.lines).toBe(1);
      expect(label.whitespace).toBe("nowrap");
      expect(label.overflow).toBe("ellipsis");
      expect(label.title).toBeTruthy();
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    )
    .toBe(true);
});

test("owner sees active codes automatically without buttons or separate code requests", async ({
  page,
}) => {
  const state = await mockJournal(page);
  await page.clock.install();
  await page.goto("/login-attempts");
  const code = page.getByTestId(`login-otp-code-${attemptId}`);
  await expect(code).toHaveText("246810");
  await expect(page.getByTestId(`login-otp-${attemptId}`)).toHaveCount(0);
  expect(state.reveals()).toBe(0);
  await page.clock.fastForward(10_050);
  await expect(code).toHaveText("246810");
  await page.clock.fastForward(300_050);
  await expect(code).toHaveText("—");
  expect(state.reveals()).toBe(0);
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toContain("246810");
});

test("administrators receive no OTP controls", async ({ page }) => {
  const state = await mockJournal(page, "ADMIN");
  await page.goto("/login-attempts");
  await expect(page.getByTestId("login-attempt-table-card")).toContainText(
    "+993 65123456",
  );
  await expect(page.getByTestId(`login-otp-${attemptId}`)).toHaveCount(0);
  expect(state.reveals()).toBe(0);
});

test("timestamps and date filters use Ashgabat even in a different device timezone", async ({
  page,
}) => {
  const state = await mockJournal(page);
  await page.goto("/login-attempts");
  await expect(page.locator(".login-attempt-created")).toHaveText(
    "30.11.2026, 01:30",
  );
  await expect(page.locator(".login-attempt-created")).not.toContainText(
    /AM|PM/,
  );
  await page.getByTestId("login-attempt-from").fill("2026-11-29T20:00");
  await expect.poll(() => state.lastFrom()).toBe("2026-11-29T15:00:00.000Z");
  await expect(page.getByTestId("login-attempt-from")).toHaveValue(
    "2026-11-29T20:00",
  );
});
