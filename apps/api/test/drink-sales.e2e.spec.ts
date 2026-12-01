import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { OrderStatus, Role, type User } from "../src/generated/prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import type { DrinkSalesResponseDto } from "../src/accounting/drink-sales.dto";

describe("drink sales report", () => {
  let app: INestApplication,
    prisma: PrismaService,
    server: Parameters<typeof request>[0];
  const users = {} as Record<Role, User>;
  const tokens = {} as Record<Role, string>;
  let branchA: string, branchB: string;
  let colaId: string;
  const auth = (role: Role) => ({ Authorization: `Bearer ${tokens[role]}` });
  const url = "/api/v1/accounting/drink-sales";
  // Asia/Ashgabat is UTC+5: 2025-03-10 local == 2025-03-09T19:00Z .. 2025-03-10T19:00Z.
  const day = "fromDate=2025-03-10&toDate=2025-03-10";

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
    const jwt = app.get(JwtService);
    for (const [index, role] of Object.values(Role).entries()) {
      users[role] = await prisma.user.create({
        data: {
          phone: `+993650077${index.toString().padStart(2, "0")}`,
          firstName: `Drinks ${role}`,
          role,
        },
      });
      tokens[role] = await jwt.signAsync({
        sub: users[role].id,
        phone: users[role].phone,
        role,
      });
    }
    const drinks = await prisma.category.create({
      data: { name: "Sowuk içgiler", slug: "drink-sales-cold", isDrink: true },
    });
    const food = await prisma.category.create({
      data: { name: "Burgerler", slug: "drink-sales-food" },
    });
    const cola = await prisma.product.create({
      data: {
        categoryId: drinks.id,
        name: "Kola",
        slug: "drink-sales-cola",
        description: "x",
        price: 15,
      },
    });
    const tea = await prisma.product.create({
      data: {
        categoryId: drinks.id,
        name: "Çaý",
        slug: "drink-sales-tea",
        description: "x",
        price: 10,
      },
    });
    const burger = await prisma.product.create({
      data: {
        categoryId: food.id,
        name: "Burger",
        slug: "drink-sales-burger",
        description: "x",
        price: 60,
      },
    });
    colaId = cola.id;
    const [a, b] = await Promise.all(
      ["A", "B"].map((name) =>
        prisma.branch.create({
          data: {
            name: `Drinks ${name}`,
            address: "x",
            latitude: 37.87,
            longitude: 58.31,
          },
        }),
      ),
    );
    branchA = a!.id;
    branchB = b!.id;
    const line = (
      product: { id: string; name: string },
      quantity: number,
      unitPrice: number,
    ) => ({
      productId: product.id,
      productName: product.name,
      quantity,
      unitPrice,
      lineTotal: quantity * unitPrice,
    });
    const makeOrder = (
      createdAt: string,
      items: ReturnType<typeof line>[],
      status: OrderStatus = OrderStatus.DELIVERED,
      branchId = branchA,
    ) => {
      const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
      return prisma.order.create({
        data: {
          customerId: users.CUSTOMER.id,
          branchId,
          createdAt: new Date(createdAt),
          status,
          subtotal,
          deliveryFee: 15,
          total: subtotal + 15,
          address: "Адрес",
          latitude: 37.87,
          longitude: 58.31,
          items: { create: items },
        },
      });
    };
    // Inside 2025-03-10 local day.
    await makeOrder("2025-03-09T19:00:00.000Z", [
      line(cola, 2, 15),
      line(burger, 1, 60),
    ]);
    await makeOrder(
      "2025-03-10T10:00:00.000Z",
      [line(cola, 1, 15), line(tea, 3, 10)],
      OrderStatus.COOKING,
      branchB,
    );
    // Cancelled order must be ignored.
    await makeOrder(
      "2025-03-10T11:00:00.000Z",
      [line(cola, 5, 15)],
      OrderStatus.CANCELLED,
    );
    // Neighbouring days are outside the one-day range.
    await makeOrder("2025-03-09T18:59:59.999Z", [line(cola, 7, 15)]);
    await makeOrder("2025-03-10T19:00:00.000Z", [line(tea, 9, 10)]);
  });

  afterAll(async () => {
    await app.close();
  });

  it("allows operators, admins and super admins only", async () => {
    await request(server).get(`${url}?${day}`).expect(401);
    for (const role of [Role.OPERATOR, Role.ADMIN, Role.SUPER_ADMIN])
      await request(server).get(`${url}?${day}`).set(auth(role)).expect(200);
    for (const role of [
      Role.CUSTOMER,
      Role.COOK,
      Role.COURIER,
      Role.ACCOUNTANT,
    ])
      await request(server).get(`${url}?${day}`).set(auth(role)).expect(403);
  });

  it("counts only drink categories, excludes cancelled orders and honours Ashgabat day bounds", async () => {
    const response = await request(server)
      .get(`${url}?${day}`)
      .set(auth(Role.OPERATOR))
      .expect(200);
    const body: unknown = response.body;
    const report = body as DrinkSalesResponseDto;
    expect(report.totals).toEqual({ quantity: 6, amount: 75, orders: 2 });
    // Same quantity: higher revenue first.
    expect(report.products).toEqual([
      expect.objectContaining({
        productId: colaId,
        name: "Kola",
        categoryName: "Sowuk içgiler",
        quantity: 3,
        amount: 45,
      }),
      expect.objectContaining({ name: "Çaý", quantity: 3, amount: 30 }),
    ]);
    expect(report.days).toEqual([
      { date: "2025-03-10", quantity: 6, amount: 75 },
    ]);
  });

  it("groups several days with zero-filled gaps and filters by branch", async () => {
    const range = "fromDate=2025-03-09&toDate=2025-03-11";
    const all = (
      await request(server)
        .get(`${url}?${range}`)
        .set(auth(Role.ADMIN))
        .expect(200)
    ).body as DrinkSalesResponseDto;
    expect(all.days.map((d) => d.date)).toEqual([
      "2025-03-09",
      "2025-03-10",
      "2025-03-11",
    ]);
    expect(all.days.map((d) => d.quantity)).toEqual([7, 6, 9]);
    expect(all.totals.quantity).toBe(22);

    const onlyB = (
      await request(server)
        .get(`${url}?${day}&branchId=${branchB}`)
        .set(auth(Role.ADMIN))
        .expect(200)
    ).body as DrinkSalesResponseDto;
    expect(onlyB.totals).toEqual({ quantity: 4, amount: 45, orders: 1 });
  });

  it("supports an optional time-of-day window", async () => {
    // 10:00Z is 15:00 local; the window 15:00-16:00 only contains that order.
    const response = await request(server)
      .get(`${url}?${day}&fromTime=15:00&toTime=16:00`)
      .set(auth(Role.OPERATOR))
      .expect(200);
    const body: unknown = response.body;
    expect((body as DrinkSalesResponseDto).totals).toEqual({
      quantity: 4,
      amount: 45,
      orders: 1,
    });
  });

  it("rejects malformed, reversed and oversized ranges", async () => {
    for (const query of [
      "fromDate=2025-3-1",
      "fromDate=2025-03-10&toDate=2025-03-09",
      "fromDate=2024-01-01&toDate=2025-12-31",
      "fromTime=25:00",
      `${day}&fromTime=12:00&toTime=11:00`,
      "branchId=not-a-uuid",
    ])
      await request(server)
        .get(`${url}?${query}`)
        .set(auth(Role.ADMIN))
        .expect(400);
  });

  it("returns empty totals when nothing was sold", async () => {
    const response = await request(server)
      .get(`${url}?fromDate=2030-01-01&toDate=2030-01-02`)
      .set(auth(Role.OPERATOR))
      .expect(200);
    const body: unknown = response.body;
    expect((body as DrinkSalesResponseDto).totals).toEqual({
      quantity: 0,
      amount: 0,
      orders: 0,
    });
    expect((body as DrinkSalesResponseDto).products).toEqual([]);
  });

  it("lets an admin flag a category as drinks through the catalog endpoints", async () => {
    const created = await request(server)
      .post("/api/v1/catalog/categories")
      .set(auth(Role.ADMIN))
      .send({ name: "Gyzgyn içgiler", isDrink: true })
      .expect(201);
    const createdBody = created.body as { id: string; isDrink: boolean };
    expect(createdBody).toMatchObject({ isDrink: true });
    const updated = await request(server)
      .patch(`/api/v1/catalog/categories/${createdBody.id}`)
      .set(auth(Role.ADMIN))
      .send({ isDrink: false })
      .expect(200);
    expect(updated.body).toMatchObject({ isDrink: false });
    await request(server)
      .post("/api/v1/catalog/categories")
      .set(auth(Role.OPERATOR))
      .send({ name: "Operator", isDrink: true })
      .expect(403);
  });
});
