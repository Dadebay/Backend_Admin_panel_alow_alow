import { expect, test, type Page } from "@playwright/test";
import type { components } from "@alowalow/api-contract";

test.use({ channel: process.env.ADMIN_QA_CHANNEL });
type Campaign = components["schemas"]["NotificationCampaignResponseDto"];
type CreateCampaign = components["schemas"]["CreateNotificationCampaignDto"];
const creator = { id: "11111111-1111-4111-8111-111111111111", phone: "+99365123456", firstName: "QA", lastName: null };
const createdAt = "2026-11-29T10:00:00.000Z";
const customer: Campaign = { id: "customer", title: "Игрушка Панда", body: "Müşterilerimize yeni menümüzü duyuruyoruz. ".repeat(8), audience: "ALL_CUSTOMERS", status: "PARTIAL", topic: null, topicMessageId: null, topicErrorCode: null, intendedUserCount: 120, deviceCount: 135, sentCount: 132, failedCount: 3, createdAt, createdBy: creator, deepLink: "/orders" };
const topic: Campaign = { ...customer, id: "topic", title: "Genel duyuru", audience: "ALL_APP_INSTALLATIONS", status: "SENT", topic: "all_app_installations", topicMessageId: "provider-id", intendedUserCount: null, deviceCount: null, sentCount: null, failedCount: null };

async function workspace(page: Page, locale = "tr", role: "ADMIN" | "SUPER_ADMIN" = "ADMIN") {
  await page.addInitScript(({ locale, creator, role }) => {
    localStorage.setItem("alowalow.admin.locale", locale);
    sessionStorage.setItem("alowalow.session.v1", JSON.stringify({ accessToken: "local-test", refreshToken: "local-refresh", expiresInSeconds: 3600, accessExpiresAt: Date.now() + 3_600_000, user: { ...creator, role } }));
  }, { locale, creator, role });
  const reads: string[] = [];
  const posts: CreateCampaign[] = [];
  const campaigns = [customer, topic];
  let failCreate = true;
  let release: (() => void) | undefined;
  let hold = false;
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api\/v1/, "");
    let json: unknown = [];
    if (request.method() === "POST" && path === "/notifications/admin/campaigns") {
      const payload = request.postDataJSON() as CreateCampaign;
      posts.push(payload);
      if (hold) await new Promise<void>((resolve) => { release = resolve; });
      if (failCreate) { await route.fulfill({ status: 409, json: { message: "Конфликт данных. Обновите страницу и повторите." } }); return; }
      const campaign: Campaign = { ...customer, ...payload, id: "created", status: "SENT", deepLink: payload.deepLink ?? null };
      campaigns.unshift(campaign);
      await route.fulfill({ status: 201, json: campaign }); return;
    }
    if (request.method() === "GET") reads.push(`${path}${url.search}`);
    if (path === "/admin-page-access/me") json = { role, allowedPages: ["NOTIFICATIONS", "CATALOG"], availablePages: ["NOTIFICATIONS", "CATALOG"], expandedPages: [], editable: false, version: 1 };
    else if (path === "/notifications/admin/campaigns") json = { items: url.searchParams.get("page") === "2" ? [{ ...topic, id: "page-two", title: "İkinci sayfa" }] : campaigns, total: 26, page: Number(url.searchParams.get("page")), limit: 25, pages: 2 };
    else if (path === "/catalog/admin/products/page") json = { items: [], page: 1, pageSize: 40, total: 0, totalPages: 0 };
    else if (path === "/catalog/admin/receipt-print-settings") json = { mainCopies: 2, mainPrinterId: null, mainPrinterIp: null, mainPrinter: null, updatedAt: createdAt };
    else if (path === "/loyalty/admin/gifts") json = [{ id: "panda", name: "Игрушка Панда", description: "Панда", imageUrl: "/qa-gift.png", pointsCost: 120, stock: null, isActive: true, sortOrder: 0, version: 1, createdAt, updatedAt: createdAt }];
    else if (path === "/qa-gift.png") { await route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64") }); return; }
    await route.fulfill({ status: 200, json });
  });
  return { reads, posts, allowCreate: () => { failCreate = false; }, holdCreate: () => { hold = true; }, releaseCreate: () => release?.() };
}

async function switchLanguage(page: Page, locale: string) {
  const button = page.getByTestId(`language-${locale}`);
  const toggle = page.getByTestId("admin-navigation-toggle");
  if (await toggle.isVisible() && await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  await button.click();
  const close = page.getByTestId("admin-navigation-close");
  if (await close.isVisible()) await close.click();
  else if (await toggle.getAttribute("aria-expanded") === "true") await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("notification cards separate customer results from unknown topic delivery and paginate through the URL", async ({ page }, testInfo) => {
  const api = await workspace(page);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/notifications");
  const card = page.getByTestId("notification-history-card-customer");
  await expect(card.getByRole("heading")).toHaveText("Игрушка Панда");
  await expect(card.locator("dd")).toHaveText(["120", "132", "3"]);
  await card.getByRole("button", { name: "Mesajın tamamı" }).click();
  await expect(card.locator(".notification-history-message p")).toHaveClass("is-expanded");
  const broadcast = page.getByTestId("notification-history-card-topic");
  await expect(broadcast).toContainText("Ulaşan cihaz sayısı bilinmiyor");
  await expect(broadcast).toContainText("Gönderim kabul edildi");
  await expect(broadcast.locator("dd")).toHaveCount(0);
  await expect(broadcast.getByTestId("notification-retry-topic")).toHaveCount(0);
  await noOverflow(page);
  await testInfo.attach("notification-history", { body: await page.screenshot({ fullPage: true, path: testInfo.outputPath("screen.png") }), contentType: "image/png" });
  await page.getByTestId("notification-page-next").click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByTestId("notification-history-card-page-two")).toBeVisible();
  const count = api.reads.filter((path) => path.startsWith("/notifications/")).length;
  await page.goBack();
  await expect(card).toBeVisible();
  expect(api.reads.filter((path) => path.startsWith("/notifications/")).length).toBe(count);
  await page.getByTestId("notification-refresh").click();
  await expect.poll(() => api.reads.filter((path) => path.startsWith("/notifications/")).length).toBe(count + 1);
  expect(errors).toEqual([]);
});

test("composer previews a preserved draft and safely retries a failed request", async ({ page }, testInfo) => {
  const api = await workspace(page);
  await page.goto("/notifications");
  await expect(page.getByTestId("notification-history-card-topic")).toBeVisible();
  const reads = api.reads.length;
  const open = page.getByTestId("notification-form-open");
  await open.click();
  const dialog = page.getByRole("dialog");
  const title = page.getByTestId("notification-title");
  await expect(title).toBeFocused();
  await expect(page.getByTestId("notification-audience-customers")).toBeChecked();
  await title.fill("Akşam menüsü");
  await page.getByTestId("notification-body").fill("Bu akşam yeni lezzetler sizi bekliyor.");
  await page.getByTestId("notification-deep-link").fill("/orders");
  await page.getByTestId("notification-audience-everyone").check();
  await expect(page.getByTestId("notification-preview")).toContainText("Akşam menüsü");
  await expect(page.getByTestId("notification-audience-description")).toContainText("misafirler");
  expect(api.reads.length).toBe(reads);
  await noOverflow(page);
  await testInfo.attach("notification-composer", { body: await page.screenshot({ path: testInfo.outputPath("composer.png") }), contentType: "image/png" });
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
  await switchLanguage(page, "tk");
  await open.click();
  await expect(title).toHaveValue("Akşam menüsü");
  await expect(dialog.getByRole("heading", { level: 2 })).toHaveText("Täze habarnama");
  await page.getByTestId("notification-send").click();
  await expect(page.getByTestId("notification-create-error")).toBeVisible();
  await expect(title).toHaveValue("Akşam menüsü");
  expect(api.posts).toHaveLength(1);
  expect(api.posts[0]).toMatchObject({ title: "Akşam menüsü", body: "Bu akşam yeni lezzetler sizi bekliyor.", audience: "ALL_APP_INSTALLATIONS", deepLink: "/orders" });
  expect(api.posts[0].idempotencyKey).toMatch(/^[a-f\d-]{36}$/);
  api.allowCreate(); api.holdCreate();
  await title.press("Enter");
  await expect(page.getByTestId("notification-send")).toBeDisabled();
  await expect(page.getByTestId("notification-form-close")).toBeDisabled();
  await expect(title).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect.poll(() => api.posts.length).toBe(2);
  expect(api.posts[1]).toEqual(api.posts[0]);
  api.releaseCreate();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByTestId("notification-success")).toContainText("Akşam menüsü");
  await expect(page.getByTestId("notification-history-card-created")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
});

for (const locale of ["tk", "tr"]) {
  test(`${locale} gift labels and forms are translated while gift media stays at the left`, async ({ page }, testInfo) => {
    const api = await workspace(page, locale, locale === "tk" ? "ADMIN" : "SUPER_ADMIN");
    await page.goto("/catalog");
    await expect(page.getByTestId("catalog-tab-hours")).toHaveCount(0);
    await expect(page.getByTestId("ordering-hours-form")).toHaveCount(0);
    expect(api.reads.some((path) => path.startsWith("/ordering-hours"))).toBe(false);
    const tab = page.getByTestId("catalog-tab-gifts");
    await expect(tab).toContainText(locale === "tk" ? "Sowgatlar" : "Hediyeler");
    await tab.click();
    const gifts = page.getByTestId("gift-manager");
    await expect(gifts.getByRole("heading", { level: 2 })).toHaveText(locale === "tk" ? "Sowgat dükany" : "Hediyeler");
    const cell = gifts.locator("tbody td").first();
    await expect(cell).toContainText("Игрушка Панда");
    const alignment = await cell.evaluate((element) => {
      const image = element.querySelector("img")!;
      const style = getComputedStyle(element);
      return { imageInset: image.getBoundingClientRect().left - element.getBoundingClientRect().left - parseFloat(style.paddingLeft) };
    });
    expect(alignment.imageInset).toBeLessThan(2);
    await noOverflow(page);
    const giftReads = api.reads.filter((path) => path === "/loyalty/admin/gifts").length;
    await page.getByTestId("gift-edit-panda").click();
    await expect(page.getByTestId("gift-name")).toHaveValue("Игрушка Панда");
    await expect(gifts).toContainText(locale === "tk" ? "Sowgady üýtgetmek" : "Hediyeyi düzenle");
    const labels = await gifts.evaluate((element) => {
      const copy = element.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('[translate="no"]').forEach((node) => node.remove());
      return copy.textContent;
    });
    expect(labels).not.toMatch(/[А-Яа-яЁё]/u);
    await testInfo.attach(`gifts-${locale}`, { body: await page.screenshot({ fullPage: true, path: testInfo.outputPath("screen.png") }), contentType: "image/png" });
    await switchLanguage(page, locale === "tk" ? "tr" : "tk");
    await expect(tab).toContainText(locale === "tk" ? "Hediyeler" : "Sowgatlar");
    await expect(gifts.locator("th").first()).toHaveText(locale === "tk" ? "Hediye" : "Sowgat");
    await expect(page.getByTestId("gift-name")).toHaveValue("Игрушка Панда");
    expect(api.reads.filter((path) => path === "/loyalty/admin/gifts").length).toBe(giftReads);
    await switchLanguage(page, "ru");
    await expect(gifts.getByRole("heading", { level: 2 })).toHaveText("Магазин подарков");
  });
}

test("an old notification prepares a new send with its original content and audience", async ({ page }) => {
  const api = await workspace(page);
  api.allowCreate();
  await page.goto("/notifications");
  const original = page.getByTestId("notification-history-card-topic");
  await page.getByTestId("notification-resend-topic").click();
  await expect(page.getByTestId("notification-title")).toHaveValue(topic.title);
  await expect(page.getByTestId("notification-body")).toHaveValue(topic.body);
  await expect(page.getByTestId("notification-deep-link")).toHaveValue("/orders");
  await expect(page.getByTestId("notification-audience-everyone")).toBeChecked();
  expect(api.posts).toHaveLength(0);
  await page.getByTestId("notification-send").click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(api.posts).toHaveLength(1);
  expect(api.posts[0]).toMatchObject({ title: topic.title, body: topic.body.trim(), audience: topic.audience, deepLink: "/orders" });
  expect(api.posts[0].idempotencyKey).toMatch(/^[a-f\d-]{36}$/);
  await expect(original).toContainText(topic.title);
  await expect(original).toContainText("Gönderim kabul edildi");
  await page.getByTestId("notification-form-open").click();
  await expect(page.getByTestId("notification-title")).toHaveValue("");
  await expect(page.getByTestId("notification-body")).toHaveValue("");
});
