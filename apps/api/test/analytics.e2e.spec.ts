import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { Role } from "../src/generated/prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import type {
  AnalyticsOverviewResponseDto,
  AnalyticsProductPageDto,
  AnalyticsLocationPageDto,
  AnalyticsEventPageDto,
} from "../src/analytics/analytics-response.dto";

describe("durable customer analytics", () => {
  let app: INestApplication,
    prisma: PrismaService,
    server: Parameters<typeof request>[0];
  const tokens = {} as Record<Role, string>;
  const users = {} as Record<Role, string>;
  const installationId = randomUUID(),
    sessionId = randomUUID();
  let productId: string, categoryId: string, cafeId: string;
  const auth = (role = Role.CUSTOMER) => ({
    Authorization: `Bearer ${tokens[role]}`,
  });
  const event = (type = "PRODUCT_TAP", extra: object = {}) => ({
    eventId: randomUUID(),
    sessionId,
    type,
    occurredAt: new Date().toISOString(),
    productId,
    ...extra,
  });
  const batch = (events = [event()], extra: object = {}) => ({
    schemaVersion: 1,
    installationId,
    platform: "ANDROID",
    appVersion: "2.0.1+21",
    locale: "ru",
    events,
    ...extra,
  });
  const root = "/api/v1/analytics";
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, "127.0.0.1");
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Parameters<typeof request>[0];
    for (const [i, role] of Object.values(Role).entries()) {
      const user = await prisma.user.create({
        data: { phone: `+9936500800${i}`, role },
      });
      users[role] = user.id;
      tokens[role] = await app
        .get(JwtService)
        .signAsync({ sub: user.id, role, phone: user.phone });
    }
    const cafe = await prisma.cafe.create({
      data: { name: "Analytics cafe", slug: "analytics" },
    });
    cafeId = cafe.id;
    const category = await prisma.category.create({
      data: { name: "Analytics category", slug: "analytics", cafeId },
    });
    categoryId = category.id;
    const product = await prisma.product.create({
      data: {
        name: "Original dish",
        slug: "analytics",
        description: "Fixture",
        price: 30,
        categoryId,
      },
    });
    productId = product.id;
  });
  afterAll(async () => {
    await app.close();
  });

  it("validates bounded typed batches and prevents identity/financial injection", async () => {
    for (const payload of [
      batch([], {}),
      batch(Array.from({ length: 51 }, () => event())),
      batch([event("BOGUS")]),
      batch([event("PRODUCT_TAP", { productId: undefined })]),
      batch([event("CART_ADD")]),
      batch([event("SCREEN_VIEW", { screen: "user/phone" })]),
      batch([event("SEARCH", { searchQuery: " " })]),
      batch([event("CHECKOUT_ERROR")]),
      batch([event("PRODUCT_TAP", { occurredAt: "2020-01-01T00:00:00Z" })]),
      batch([
        event("PRODUCT_TAP", {
          occurredAt: new Date(Date.now() + 600000).toISOString(),
        }),
      ]),
      batch([
        event("PRODUCT_TAP", {
          occurredAt: new Date().toISOString().replace("Z", ""),
        }),
      ]),
      batch([event("PRODUCT_TAP", { properties: { phone: "private" } })]),
      batch([event()], { userId: users.SUPER_ADMIN }),
      batch([event()], { schemaVersion: 2 }),
      batch([event("PRODUCT_TAP", { variantId: randomUUID() })]),
      batch([event("PRODUCT_TAP", { categoryId: randomUUID() })]),
      batch([event("PRODUCT_TAP", { searchQuery: "invalid" })]),
      batch([
        event("CAFE_VIEW", { productId: undefined, cafeId: randomUUID() }),
      ]),
    ]) {
      await request(server)
        .post(`${root}/guest-events`)
        .send(payload)
        .expect(400);
    }
    const same = event();
    await request(server)
      .post(`${root}/guest-events`)
      .send(batch([same, same]))
      .expect(400);
    await request(server).post(`${root}/events`).send(batch()).expect(401);
  });

  it("commits atomically, deduplicates concurrent retries and preserves actor/name snapshots", async () => {
    const shared = event();
    const replies = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(server)
          .post(`${root}/events`)
          .set(auth())
          .send(batch([shared]))
          .expect(200),
      ),
    );
    expect(
      replies.reduce(
        (n, r) => n + (r.body as { inserted: number }).inserted,
        0,
      ),
    ).toBe(1);
    await prisma.product.update({
      where: { id: productId },
      data: { name: "Renamed dish" },
    });
    await request(server)
      .post(`${root}/guest-events`)
      .send(batch([shared]))
      .expect(200);
    const saved = await prisma.analyticsEvent.findUniqueOrThrow({
      where: {
        installationId_eventId: { installationId, eventId: shared.eventId },
      },
    });
    expect(saved).toMatchObject({
      userId: users.CUSTOMER,
      actorRole: Role.CUSTOMER,
      productName: "Original dish",
      categoryId,
      cafeId,
    });
    const good = event();
    await request(server)
      .post(`${root}/events`)
      .set(auth())
      .send(batch([good, event("BANNER_TAP", { bannerId: randomUUID() })]))
      .expect(400);
    expect(
      await prisma.analyticsEvent.count({ where: { eventId: good.eventId } }),
    ).toBe(0);
    const guest = event();
    await request(server)
      .post(`${root}/guest-events`)
      .set(auth())
      .send(batch([guest]))
      .expect(200);
    await request(server)
      .post(`${root}/events`)
      .set(auth())
      .send(batch([guest]))
      .expect(200);
    expect(
      await prisma.analyticsEvent.findFirst({
        where: { eventId: guest.eventId },
      }),
    ).toMatchObject({ userId: null, actorRole: null });
    await prisma.user.update({
      where: { id: users.CUSTOMER },
      data: { isActive: false },
    });
    await request(server)
      .post(`${root}/events`)
      .set(auth())
      .send(batch())
      .expect(401);
    await prisma.user.update({
      where: { id: users.CUSTOMER },
      data: { isActive: true },
    });
  });

  it("records the complete supported vocabulary and accepts offline time", async () => {
    const banner = await prisma.banner.create({
      data: { title: "Analytics", imageUrl: "/test.webp" },
    });
    const observations = [
      event("APP_OPEN", { productId: undefined }),
      event("SCREEN_VIEW", { screen: "home" }),
      event("CAFE_VIEW", { cafeId }),
      event("CATEGORY_VIEW", { categoryId }),
      event("PRODUCT_VIEW"),
      event("SEARCH", { searchQuery: "  PILAF  ", resultCount: 2 }),
      event("CART_ADD", { quantity: 2 }),
      event("CART_REMOVE", { quantity: 1 }),
      event("CART_VIEW"),
      event("CART_CLEAR"),
      event("CHECKOUT_START"),
      event("CHECKOUT_ERROR", { errorCode: "NETWORK" }),
      event("FAVORITE_ADD"),
      event("FAVORITE_REMOVE"),
      event("BANNER_TAP", { bannerId: banner.id }),
      event("NOTIFICATION_OPEN"),
    ];
    await request(server)
      .post(`${root}/events`)
      .set(auth())
      .send(batch(observations))
      .expect(200);
    await request(server)
      .post(`${root}/guest-events`)
      .send(
        batch([
          event("PRODUCT_VIEW", {
            occurredAt: new Date(Date.now() - 86400000).toISOString(),
          }),
        ]),
      )
      .expect(200);
    const staff = await request(server)
      .post(`${root}/events`)
      .set(auth(Role.OPERATOR))
      .send(batch([event()]))
      .expect(200);
    expect((staff.body as { inserted: number }).inserted).toBe(1);
    expect(
      await prisma.analyticsEvent.findFirst({
        where: { type: "SEARCH", installationId },
      }),
    ).toMatchObject({ searchQuery: "pilaf" });
  });

  it("denies every report to non-owners even with expanded page grants", async () => {
    await prisma.adminRolePageAccess.upsert({
      where: { role: Role.OPERATOR },
      create: {
        role: Role.OPERATOR,
        allowedPages: ["ACCOUNTING", "MARKETING"],
      },
      update: { allowedPages: ["ACCOUNTING", "MARKETING"] },
    });
    try {
      for (const path of ["overview", "products", "locations", "events"]) {
        await request(server).get(`${root}/${path}`).expect(401);
        for (const role of Object.values(Role).filter(
          (r) => r !== Role.SUPER_ADMIN,
        ))
          await request(server)
            .get(`${root}/${path}`)
            .set(auth(role))
            .expect(403);
      }
    } finally {
      await prisma.adminRolePageAccess.delete({
        where: { role: Role.OPERATOR },
      });
    }
  });

  it("aggregates multi-year authoritative orders, cancellations, local boundaries, variants and map demand", async () => {
    const makeOrder = (
      at: string,
      status: "COOKING" | "CANCELLED" = "COOKING",
      source: "CUSTOMER_APP" | "STAFF_PHONE" = "CUSTOMER_APP",
      coordinates = true,
    ) =>
      prisma.order.create({
        data: {
          customerId: users.CUSTOMER,
          createdAt: new Date(at),
          status,
          source,
          subtotal: 90,
          discount: 10,
          deliveryFee: 15,
          total: 95,
          address: "Never exposed",
          addressLocationStatus: coordinates
            ? "MAP_CONFIRMED"
            : "MANUAL_UNVERIFIED",
          latitude: coordinates ? 37.871 : null,
          longitude: coordinates ? 58.314 : null,
          deliveryEtrapName: "District",
          deliveryWelayatName: "Ahal",
          items: {
            create: [
              {
                productId,
                productName: "Old dish",
                quantity: 2,
                unitPrice: 30,
                lineTotal: 60,
              },
              {
                productId,
                productName: "Old dish",
                quantity: 1,
                unitPrice: 30,
                lineTotal: 30,
              },
            ],
          },
        },
      });
    await makeOrder("2025-01-01T19:00:00Z"); // Jan 2, 00:00 local
    await makeOrder("2025-01-02T18:59:59.999Z");
    await makeOrder("2025-01-02T12:00:00Z", "CANCELLED");
    await makeOrder("2025-01-02T13:00:00Z", "COOKING", "STAFF_PHONE");
    await makeOrder("2025-01-02T19:00:00Z", "COOKING", "CUSTOMER_APP", false); // Jan 3
    const range = "fromDate=2025-01-02&toDate=2025-01-02";
    const overview = await request(server)
      .get(`${root}/overview?${range}`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(200);
    expect((overview.body as AnalyticsOverviewResponseDto).orders).toEqual({
      created: 3,
      cancelled: 1,
      accepted: 2,
      customers: 1,
      orderedFoodAmount: 160,
      orderedDeliveryAmount: 30,
    });
    expect((overview.body as AnalyticsOverviewResponseDto).daily).toEqual([
      {
        date: "2025-01-02",
        events: 0,
        installations: 0,
        orders: 2,
        cancelled: 1,
      },
    ]);
    const products = await request(server)
      .get(`${root}/products?${range}&sort=orders`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(200);
    expect((products.body as AnalyticsProductPageDto).items).toEqual([
      expect.objectContaining({
        productId,
        orders: 2,
        quantity: 6,
        orderedLineAmount: 180,
      }),
    ]);
    const locations = await request(server)
      .get(`${root}/locations?${range}`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(200);
    expect((locations.body as AnalyticsLocationPageDto).items[0]).toMatchObject(
      {
        district: "District",
        orders: 2,
        latitudeCenter: 37.875,
        longitudeCenter: 58.315,
        orderedFoodAmount: 160,
      },
    );
    const phone = await request(server)
      .get(`${root}/overview?${range}&source=STAFF_PHONE`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(200);
    expect((phone.body as AnalyticsOverviewResponseDto).orders.created).toBe(1);
    const long = await request(server)
      .get(`${root}/overview?fromDate=2025-01-01&toDate=2026-12-31`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(200);
    expect(
      (long.body as AnalyticsOverviewResponseDto).engagement.events,
    ).toBeGreaterThan(0);
    const now = await request(server)
      .get(`${root}/overview`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(200);
    expect((now.body as AnalyticsOverviewResponseDto).searches).toContainEqual({
      query: "pilaf",
      count: 1,
    });
    expect((now.body as AnalyticsOverviewResponseDto).engagement.events).toBe(
      await prisma.analyticsEvent.count({
        where: { OR: [{ actorRole: null }, { actorRole: "CUSTOMER" }] },
      }),
    );
    for (const q of [
      "fromDate=2026-02-30",
      "fromDate=2026-11-02&toDate=2026-11-01",
      "fromDate=2020-01-01&toDate=2026-01-01",
      "source=INVALID",
    ])
      await request(server)
        .get(`${root}/overview?${q}`)
        .set(auth(Role.SUPER_ADMIN))
        .expect(400);
    await request(server)
      .get(`${root}/products?sort=invalid`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(400);
    await request(server)
      .get(`${root}/locations?limit=101`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(400);
  });

  it("exports a stable cursor timeline filtered to the chosen actor", async () => {
    let cursor: string | null = null;
    const ids: string[] = [];
    do {
      const response = await request(server)
        .get(
          `${root}/events?limit=2&userId=${users.CUSTOMER}${cursor ? `&cursor=${cursor}` : ""}`,
        )
        .set(auth(Role.SUPER_ADMIN))
        .expect(200);
      const data = response.body as AnalyticsEventPageDto;
      expect(data.items.every((e) => e.userId === users.CUSTOMER)).toBe(true);
      ids.push(...data.items.map((e) => e.id));
      cursor = data.nextCursor;
    } while (cursor);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(
      await prisma.analyticsEvent.count({ where: { userId: users.CUSTOMER } }),
    );
    await request(server)
      .get(`${root}/events?cursor=${randomUUID()}`)
      .set(auth(Role.SUPER_ADMIN))
      .expect(400);
  });
});
