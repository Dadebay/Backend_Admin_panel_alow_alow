import { expect, test, type Page } from "@playwright/test";
import type { components } from "@alowalow/api-contract";

test.use({ channel: process.env.ADMIN_QA_CHANNEL });
type Day = components["schemas"]["AccountingShiftResponseDto"];
type Packet = components["schemas"]["CashHandoffResponseDto"];
const userId = "11111111-1111-4111-8111-111111111111";
const currentId = "22222222-2222-4222-8222-222222222222";
const legacyId = "33333333-3333-4333-8333-333333333333";
const submittedId = "44444444-4444-4444-8444-444444444444";
const rangeUrl =
  "/accounting?inspection=shifts&fromDate=2026-11-27&toDate=2026-11-29";
const author = { id: userId, firstName: "Aman", lastName: "Döwlet" };
const packet = (
  id: string,
  day: string,
  expectedAmount: number,
  declaredAmount = expectedAmount,
): Packet => ({
  id,
  shiftKey: `${day}:day`,
  shiftName: "Day",
  periodStart: `${day}T00:00:00.000Z`,
  periodEnd: `${day}T12:00:00.000Z`,
  expectedAmount,
  declaredAmount,
  settlementCount: 5,
  status: "SUBMITTED",
  submittedAt: "2026-11-29T10:00:00.000Z",
  submittedBy: author,
  note: "Kassa barlandy",
  confirmedAt: null,
  confirmedBy: null,
});
const originalDays: Day[] = [
  {
    shiftKey: "2026-11-27:day",
    shiftName: "Day",
    periodStart: "2026-11-26T19:00:00.000Z",
    periodEnd: "2026-11-27T19:00:00.000Z",
    isComplete: true,
    expectedAmount: 500,
    availableAmount: 0,
    settlementCount: 5,
    canSubmit: false,
    state: "SUBMITTED",
    handoff: packet(currentId, "2026-11-27", 500, 480),
    historicalHandoffs: [],
  },
  {
    shiftKey: "2026-11-28:day",
    shiftName: "Day",
    periodStart: "2026-11-27T19:00:00.000Z",
    periodEnd: "2026-11-28T19:00:00.000Z",
    isComplete: true,
    expectedAmount: 800,
    availableAmount: 600,
    settlementCount: 10,
    canSubmit: true,
    state: "READY",
    handoff: null,
    historicalHandoffs: [
      {
        ...packet(legacyId, "2026-11-28", 200),
        shiftKey: "2026-11-28:first",
        periodStart: "2026-11-27T19:00:00.000Z",
        periodEnd: "2026-11-28T07:00:00.000Z",
      },
    ],
  },
  {
    shiftKey: "2026-11-29:day",
    shiftName: "Day",
    periodStart: "2026-11-28T19:00:00.000Z",
    periodEnd: "2026-11-29T19:00:00.000Z",
    isComplete: false,
    expectedAmount: 450.5,
    availableAmount: 450.5,
    settlementCount: 3,
    canSubmit: false,
    state: "OPEN",
    handoff: null,
    historicalHandoffs: [],
  },
];

async function workspace(page: Page, role = "SUPER_ADMIN", locale = "tr") {
  await page.addInitScript(
    ({ role, locale, userId }) => {
      localStorage.setItem("alowalow.admin.locale", locale);
      sessionStorage.setItem(
        "alowalow.session.v1",
        JSON.stringify({
          accessToken: "cash-qa",
          refreshToken: "cash-qa-refresh",
          accessExpiresAt: Date.now() + 3_600_000,
          expiresInSeconds: 3600,
          user: {
            id: userId,
            role,
            phone: "+99365123456",
            firstName: "QA",
            lastName: null,
          },
        }),
      );
    },
    { role, locale, userId },
  );
  const days = structuredClone(originalDays);
  const reads: string[] = [];
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  let hold = false;
  let fail = false;
  let release: (() => void) | undefined;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    let json: unknown = [];
    if (request.method() !== "GET") {
      const body = request.postDataJSON() as Record<string, unknown>;
      writes.push({ path, body });
      if (hold)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      if (path === "/accounting/handoffs") {
        const day = days.find(({ shiftKey }) => shiftKey === body.shiftKey)!;
        day.handoff = {
          ...packet(
            submittedId,
            "2026-11-28",
            day.availableAmount,
            Number(body.declaredAmount),
          ),
          shiftKey: day.shiftKey,
          periodStart: day.periodStart,
          periodEnd: day.periodEnd,
          note: String(body.note ?? ""),
        };
        day.state = "SUBMITTED";
        day.canSubmit = false;
        day.availableAmount = 0;
        if (fail) {
          await route.fulfill({
            status: 409,
            json: { message: "Cash packet changed; reload and try again" },
          });
          return;
        }
        await route.fulfill({ status: 201, json: day.handoff });
        return;
      }
      const all = days.flatMap((day) => [
        ...day.historicalHandoffs,
        ...(day.handoff ? [day.handoff] : []),
      ]);
      const target = all.find(
        ({ id }) => path === `/accounting/handoffs/${id}/confirm`,
      )!;
      target.status = "CONFIRMED";
      target.confirmedBy = { ...author, firstName: "Hasapçy" };
      target.confirmedAt = "2026-11-29T17:00:00.000Z";
      const currentDay = days.find((day) => day.handoff?.id === target.id);
      if (currentDay) currentDay.state = "CONFIRMED";
      await route.fulfill({ json: target });
      return;
    }
    reads.push(`${path}${url.search}`);
    if (path === "/admin-page-access/me")
      json = {
        role,
        allowedPages: ["ACCOUNTING"],
        availablePages: ["ACCOUNTING"],
        expandedPages: [],
        editable: false,
        version: 1,
      };
    else if (path === "/accounting/days") json = days;
    else if (path === "/accounting/report") {
      const packets = days.flatMap((day) => [
        ...day.historicalHandoffs,
        ...(day.handoff ? [day.handoff] : []),
      ]);
      json = {
        fromDate: "2026-11-27",
        toDate: "2026-11-29",
        timeZone: "Asia/Ashgabat",
        summary: {
          collectedAmount: 1750.5,
          completedOrders: 18,
          averageOrderAmount: 97.25,
          submittedAmount: packets.reduce(
            (sum, item) => sum + item.expectedAmount,
            0,
          ),
          confirmedAmount: packets
            .filter(({ status }) => status === "CONFIRMED")
            .reduce((sum, item) => sum + item.expectedAmount, 0),
          declaredHandoffAmount: packets.reduce(
            (sum, item) => sum + item.declaredAmount,
            0,
          ),
          handoffDiscrepancy: packets.reduce(
            (sum, item) => sum + item.declaredAmount - item.expectedAmount,
            0,
          ),
          outstandingAmount: days.reduce(
            (sum, item) => sum + item.availableAmount,
            0,
          ),
          cancelledOrders: 1,
          cancellationRate: 5,
        },
        daily: [
          { date: "2026-11-27", amount: 500, orderCount: 5 },
          { date: "2026-11-28", amount: 800, orderCount: 10 },
          { date: "2026-11-29", amount: 450.5, orderCount: 3 },
        ],
        handoffs: packets,
        popularProducts: [
          {
            productId: currentId,
            productName: "Игрушка Панда",
            quantity: 8,
            revenue: 300,
          },
        ],
      };
    } else if (path === "/accounting/sales")
      json = {
        items: [],
        total: 0,
        page: 1,
        limit: 25,
        pages: 0,
        summary: { foodAmount: 0, deliveryAmount: 0, totalAmount: 0 },
      };
    await route.fulfill({ json });
  });
  return {
    reads,
    writes,
    hold: () => {
      hold = true;
    },
    release: () => release?.(),
    conflict: () => {
      fail = true;
    },
  };
}

async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}

test("cash first view keeps four amounts and daily actions, with reports and sales on demand", async ({
  page,
}, testInfo) => {
  const api = await workspace(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(rangeUrl);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Günlük kasa",
  );
  await expect(page.getByTestId("accounting-summary").locator("dd")).toHaveText(
    ["1.750,50 TMT", "700,00 TMT", "0,00 TMT", "1.050,50 TMT"],
  );
  await expect(page.locator(".cash-day")).toHaveCount(3);
  await expect(page.getByTestId("cash-total-discrepancy")).toContainText(
    "-20,00 TMT",
  );
  await expect(page.getByTestId("accounting-sales")).toHaveCount(0);
  await expect(page.getByTestId("accounting-products")).toHaveCount(0);
  expect(
    api.reads.filter((path) => path.startsWith("/accounting/days?")),
  ).toHaveLength(1);
  expect(
    api.reads.filter((path) => path.startsWith("/accounting/sales?")),
  ).toHaveLength(0);
  await expect(
    page.getByTestId("admin-navigation").locator('a[href="/meal-config"]'),
  ).toHaveCount(0);
  await noOverflow(page);
  expect(
    await page.locator(".accounting-workspace-nav button").evaluateAll((buttons) =>
      buttons.every((button) => button.scrollWidth <= button.clientWidth + 1),
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("cash-overview.png"),
    fullPage: true,
  });
  const reportReads = api.reads.filter((path) =>
    path.startsWith("/accounting/report?"),
  ).length;
  await page.getByTestId("cash-report-toggle").click();
  await expect(page.getByTestId("accounting-products")).toContainText(
    "Игрушка Панда",
  );
  expect(
    api.reads.filter((path) => path.startsWith("/accounting/report?")),
  ).toHaveLength(reportReads);
  await page.getByTestId("cash-report-toggle").click();
  await page.getByTestId("cash-sales-toggle").click();
  await expect(page.getByTestId("accounting-sales")).toBeVisible();
  await expect(page).toHaveURL(/cashPanel=sales/);
  expect(
    api.reads.filter((path) => path.startsWith("/accounting/sales?")),
  ).toHaveLength(1);
  await page.getByTestId("cash-sales-toggle").click();
  await expect(page.getByTestId("accounting-sales")).toHaveCount(0);
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test("administrator hands over the actual amount without exposing the financial report", async ({
  page,
}, testInfo) => {
  const api = await workspace(page, "ADMIN");
  await page.goto(rangeUrl);
  await page.getByTestId("accounting-submit-2026-11-28:day").click();
  const dialog = page.getByTestId("cash-handoff-dialog");
  const amount = page.getByTestId("cash-handoff-amount");
  await expect(amount).toBeFocused();
  await expect(amount).toHaveValue("600");
  const initialReads = api.reads.length;
  await amount.fill("585");
  await page
    .getByTestId("cash-handoff-note")
    .fill("15 TMT eksik teslim edildi");
  expect(api.reads).toHaveLength(initialReads);
  await page.screenshot({ path: testInfo.outputPath("cash-handoff.png") });
  api.hold();
  await page.getByTestId("cash-handoff-submit").click();
  await expect(amount).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect.poll(() => api.writes.length).toBe(1);
  api.release();
  await expect(dialog).toHaveCount(0);
  expect(api.writes[0]).toEqual({
    path: "/accounting/handoffs",
    body: {
      shiftKey: "2026-11-28:day",
      declaredAmount: 585,
      note: "15 TMT eksik teslim edildi",
    },
  });
  await expect(page.getByTestId("cash-success")).toContainText("devredildi");
  await expect(
    page.getByTestId("cash-discrepancy-2026-11-28:day"),
  ).toContainText("-15,00 TMT");
  expect(
    api.reads.filter((path) => path.startsWith("/accounting/report?")),
  ).toHaveLength(0);
  expect(
    api.reads.filter((path) => path.startsWith("/accounting/days?")),
  ).toHaveLength(2);
  await noOverflow(page);
});

test("accountant confirms current and historical packets while amount discrepancies stay visible", async ({
  page,
}) => {
  const api = await workspace(page, "ACCOUNTANT");
  await page.goto(rangeUrl);
  await expect(
    page.getByTestId("accounting-submit-2026-11-28:day"),
  ).toHaveCount(0);
  await expect(page.getByTestId("cash-sales-toggle")).toHaveCount(0);
  await page.getByTestId("accounting-confirm-2026-11-27:day").click();
  await expect(
    page.getByTestId("accounting-shift-2026-11-27:day"),
  ).toContainText("Onaylandı");
  await expect(
    page.getByTestId("cash-discrepancy-2026-11-27:day"),
  ).toContainText("-20,00 TMT");
  await page.getByTestId("accounting-details-2026-11-28:day").click();
  await page.getByTestId(`accounting-confirm-${legacyId}`).click();
  expect(api.writes).toEqual([
    { path: `/accounting/handoffs/${currentId}/confirm`, body: {} },
    { path: `/accounting/handoffs/${legacyId}/confirm`, body: {} },
  ]);
  await expect(
    page.getByTestId("accounting-shift-2026-11-28:day"),
  ).toContainText("Hasapçy Döwlet");
  await noOverflow(page);
});

test("a stale handoff refreshes the cash record while retaining the draft", async ({
  page,
}) => {
  const api = await workspace(page, "ADMIN");
  api.conflict();
  await page.goto(rangeUrl);
  await page.getByTestId("accounting-submit-2026-11-28:day").click();
  await page.getByTestId("cash-handoff-amount").fill("590");
  await page.getByTestId("cash-handoff-note").fill("Düzeltilecek kasa kaydı");
  await page.getByTestId("cash-handoff-submit").click();
  await expect(
    page.getByTestId("cash-handoff-dialog").getByRole("alert"),
  ).toContainText("Kasa kaydı değişti");
  await expect(page.getByTestId("cash-handoff-amount")).toHaveValue("590");
  await expect(page.getByTestId("cash-handoff-submit")).toBeDisabled();
  await page
    .getByTestId("cash-handoff-dialog")
    .getByRole("button", { name: "Kapat", exact: true })
    .click();
  await expect(
    page.getByTestId("accounting-submit-2026-11-28:day"),
  ).toHaveCount(0);
  expect(api.writes).toHaveLength(1);
});

test("cash labels switch languages without refetching the same financial data", async ({
  page,
}) => {
  const api = await workspace(page);
  await page.goto(rangeUrl);
  await expect(page.getByTestId("accounting-summary")).toBeVisible();
  const initial = api.reads.length;
  for (const [locale, title] of [
    ["tk", "Gündelik kassa"],
    ["ru", "Касса за день"],
  ]) {
    const toggle = page.getByTestId("admin-navigation-toggle");
    if (
      (await toggle.isVisible()) &&
      (await toggle.getAttribute("aria-expanded")) !== "true"
    )
      await toggle.click();
    await page.getByTestId(`language-${locale}`).click();
    const close = page.getByTestId("admin-navigation-close");
    if (await close.isVisible()) await close.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
  expect(api.reads).toHaveLength(initial);
  await noOverflow(page);
});
