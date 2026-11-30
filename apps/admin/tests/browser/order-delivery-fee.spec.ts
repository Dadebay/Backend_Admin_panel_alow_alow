import { expect, test, type Page } from "@playwright/test";
import { writeFile } from "node:fs/promises";

test.use({ channel: process.env.ADMIN_QA_CHANNEL });

const orderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const lagmanId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const fixtureOrder = {
  id: orderId,
  number: 42,
  customerId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  addressId: null,
  branchId: null,
  cookId: null,
  courierId: "99999999-9999-4999-8999-999999999999",
  promoCodeId: null,
  deliveryEtrapId: 1,
  status: "ASSIGNED_TO_COURIER",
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

async function workspace(
  page: Page,
  role = "ADMIN",
  status = "ASSIGNED_TO_COURIER",
) {
  await page.addInitScript((role) => {
    localStorage.setItem("alowalow.admin.locale", "tr");
    sessionStorage.setItem(
      "alowalow.session.v1",
      JSON.stringify({
        accessToken: "fee-qa",
        refreshToken: "fee-refresh",
        accessExpiresAt: Date.now() + 3_600_000,
        expiresInSeconds: 3600,
        user: {
          id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          role,
          phone: "+99365111111",
          firstName: "QA",
          lastName: null,
        },
      }),
    );
  }, role);
  let order = { ...fixtureOrder, status };
  const other = {
    ...fixtureOrder,
    id: "77777777-7777-4777-8777-777777777777",
    number: 43,
    status,
  };
  const requests: Record<string, unknown>[] = [];
  const reads: string[] = [];
  let conflict = false;
  let hold = false;
  let release: (() => void) | undefined;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    let json: unknown = [];
    if (path === `/orders/${orderId}/delivery-fee`) {
      const body = request.postDataJSON() as Record<string, unknown>;
      requests.push(body);
      if (hold)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      if (conflict) {
        order = { ...order, version: 2, deliveryFee: 20, total: 50 };
        await route.fulfill({
          status: 409,
          json: { message: "Order changed; reload and try again" },
        });
        return;
      }
      order = {
        ...order,
        version: 2,
        deliveryFee: Number(body.deliveryFee),
        total: 30 + Number(body.deliveryFee),
      };
      await route.fulfill({ json: order });
      return;
    }
    if (path === "/admin-page-access/me")
      json = {
        role,
        allowedPages: ["ORDERS"],
        availablePages: ["ORDERS"],
        expandedPages: role === "ADMIN" ? [] : ["ORDERS"],
        version: 1,
        editable: false,
      };
    else if (path === "/orders") {
      reads.push(request.url());
      json = { items: [order, other], page: 1, limit: 100, total: 2, pages: 1 };
    } else if (
      path === "/receipt-print-tasks" ||
      path === "/receipt-print-tasks/history"
    )
      json = {
        consumerMode: "DIRECT_AGENT",
        items: [],
        pending: 0,
        needsAttention: 0,
      };
    await route.fulfill({ json });
  });
  return {
    reads,
    requests,
    failWithConflict: () => {
      conflict = true;
    },
    hold: () => {
      hold = true;
    },
    release: () => release?.(),
  };
}

async function expand(page: Page) {
  await page.getByTestId(`order-kanban-summary-${orderId}`).click();
  return page.getByTestId(`order-delivery-fee-edit-${orderId}`);
}

for (const role of ["ADMIN", "OPERATOR"]) {
  test(`${role} corrects delivery from the card and table without map coordinates`, async ({
    page,
  }, testInfo) => {
    const api = await workspace(page, role);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/orders");
    const trigger = await expand(page);
    await trigger.evaluate((button) => {
      button.addEventListener(
        "click",
        () => {
          const started = performance.now();
          const focused = (event: FocusEvent) => {
            if (
              !(event.target instanceof HTMLElement) ||
              event.target.dataset.testid !== "order-delivery-fee-amount"
            )
              return;
            button.setAttribute(
              "data-qa-dialog-focus-ms",
              String(performance.now() - started),
            );
            document.removeEventListener("focusin", focused);
          };
          document.addEventListener("focusin", focused);
        },
        { once: true, capture: true },
      );
    });
    const openedAt = Date.now();
    await trigger.click();
    const dialog = page.getByTestId("order-delivery-fee-dialog");
    const amount = page.getByTestId("order-delivery-fee-amount");
    await expect(amount).toBeFocused();
    const openMilliseconds = Date.now() - openedAt;
    await expect(amount).toHaveValue("10");
    await expect(page.getByTestId("order-delivery-fee-save")).toBeDisabled();
    const initialReads = api.reads.length;
    await amount.fill("8,25");
    await expect(page.getByTestId("order-delivery-fee-total")).toHaveText(
      "38.25 TMT",
    );
    await page.getByTestId("order-delivery-fee-save").click();
    await expect(dialog.getByRole("alert")).toContainText("gerekçe");
    expect(api.requests).toHaveLength(0);
    await page
      .getByTestId("order-delivery-fee-reason")
      .fill("Adres için ücret doğrulandı");
    expect(api.reads).toHaveLength(initialReads);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("delivery-fee-editor.png"),
    });
    const metricsPath = testInfo.outputPath("interaction-metrics.json");
    await writeFile(
      metricsPath,
      JSON.stringify({
        openMilliseconds,
        eventToFocusMilliseconds: Number(
          await trigger.getAttribute("data-qa-dialog-focus-ms"),
        ),
        additionalOrderReadsWhileTyping: api.reads.length - initialReads,
      }),
    );
    await testInfo.attach("interaction-metrics", {
      path: metricsPath,
      contentType: "application/json",
    });
    api.hold();
    await page.getByTestId("order-delivery-fee-save").click();
    await expect(amount).toBeDisabled();
    await expect(page.getByTestId("order-delivery-fee-close")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Enter");
    await expect.poll(() => api.requests.length).toBe(1);
    api.release();
    await expect(dialog).toHaveCount(0);
    expect(api.requests[0]).toEqual({
      version: 1,
      deliveryFee: 8.25,
      reason: "Adres için ücret doğrulandı",
    });
    await expect(
      page.getByTestId(`order-kanban-payment-${orderId}`),
    ).toContainText("38.25 TMT");
    await expect(page.getByTestId("order-delivery-fee-success")).toContainText(
      "güncellendi",
    );
    await expect(trigger).toBeFocused();
    const refreshes = api.reads.slice(initialReads);
    expect(refreshes.length).toBeGreaterThan(0);
    expect(new Set(refreshes).size).toBe(refreshes.length);
    await page.getByTestId("orders-view-table").click();
    await page.getByTestId(`order-delivery-fee-edit-${orderId}`).click();
    await expect(amount).toHaveValue("8.25");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("a concurrent correction retains the draft and requires reopening with the fresh version", async ({
  page,
}) => {
  const api = await workspace(page);
  api.failWithConflict();
  await page.goto("/orders");
  const trigger = await expand(page);
  await trigger.click();
  await page.getByTestId("order-delivery-fee-amount").fill("8");
  await page
    .getByTestId("order-delivery-fee-reason")
    .fill("Adres için ücret doğrulandı");
  await page.getByTestId("order-delivery-fee-save").click();
  await expect(page.getByTestId("order-delivery-fee-error")).toContainText(
    "güncel bilgileri",
  );
  await expect(page.getByTestId("order-delivery-fee-amount")).toHaveValue("8");
  await expect(page.getByTestId("order-delivery-fee-save")).toBeDisabled();
  await page.getByTestId("order-delivery-fee-close").click();
  await trigger.click();
  await expect(page.getByTestId("order-delivery-fee-amount")).toHaveValue("20");
  expect(api.requests).toHaveLength(1);
});

for (const [role, status] of [
  ["OPERATOR", "OUT_FOR_DELIVERY"],
  ["ADMIN", "OUT_FOR_DELIVERY"],
]) {
  test(`${role} cannot correct delivery in ${status}`, async ({ page }) => {
    await workspace(page, role, status);
    await page.goto("/orders");
    await expand(page);
    await expect(
      page.getByTestId(`order-delivery-fee-edit-${orderId}`),
    ).toHaveCount(0);
    await page.getByTestId("orders-view-table").click();
    await expect(
      page.getByTestId(`order-delivery-fee-edit-${orderId}`),
    ).toHaveCount(0);
  });
}
