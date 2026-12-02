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
import type { CourierStatsResponseDto } from "../src/tracking/courier-stats.dto";

describe("courier stats", () => {
  let app: INestApplication,
    prisma: PrismaService,
    server: Parameters<typeof request>[0];
  const users = {} as Record<Role, User>;
  const tokens = {} as Record<Role, string>;
  const auth = (role: Role) => ({ Authorization: `Bearer ${tokens[role]}` });
  const url = "/api/v1/tracking/courier-stats";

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
          phone: `+993650087${index.toString().padStart(2, "0")}`,
          firstName: `Stats ${role}`,
          role,
        },
      });
      tokens[role] = await jwt.signAsync({
        sub: users[role].id,
        phone: users[role].phone,
        role,
      });
    }
    const second = await prisma.user.create({
      data: { phone: "+99365008799", firstName: "Second", role: Role.COURIER },
    });
    const make = (
      courierId: string,
      deliveredAt: string,
      status: OrderStatus,
      fee = 15,
    ) =>
      prisma.order.create({
        data: {
          customerId: users.CUSTOMER.id,
          courierId,
          status,
          createdAt: new Date(deliveredAt),
          deliveredAt: new Date(deliveredAt),
          subtotal: 50,
          deliveryFee: fee,
          total: 50 + fee,
          address: "x",
          latitude: 37.87,
          longitude: 58.31,
        },
      });
    // 2025-03-10 local day = 2025-03-09T19:00Z .. 2025-03-10T19:00Z (UTC+5).
    await make(
      users.COURIER.id,
      "2025-03-10T08:00:00.000Z",
      OrderStatus.DELIVERED,
    );
    await make(
      users.COURIER.id,
      "2025-03-10T09:00:00.000Z",
      OrderStatus.CASH_RETURNED,
      20,
    );
    await make(
      users.COURIER.id,
      "2025-03-10T10:00:00.000Z",
      OrderStatus.CANCELLED,
    );
    await make(
      users.COURIER.id,
      "2025-03-10T19:00:00.000Z",
      OrderStatus.DELIVERED,
    );
    await make(
      second.id,
      "2025-03-10T11:00:00.000Z",
      OrderStatus.RECONCILED,
      10,
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it("is limited to operators and admins", async () => {
    const q = "?fromDate=2025-03-10&toDate=2025-03-10";
    await request(server)
      .get(url + q)
      .expect(401);
    for (const role of [Role.OPERATOR, Role.ADMIN, Role.SUPER_ADMIN])
      await request(server)
        .get(url + q)
        .set(auth(role))
        .expect(200);
    for (const role of [
      Role.COOK,
      Role.COURIER,
      Role.CUSTOMER,
      Role.ACCOUNTANT,
    ])
      await request(server)
        .get(url + q)
        .set(auth(role))
        .expect(403);
  });

  it("ranks couriers by delivered orders, excluding cancelled and out-of-range orders", async () => {
    const { body } = (await request(server)
      .get(`${url}?fromDate=2025-03-10&toDate=2025-03-10`)
      .set(auth(Role.OPERATOR))
      .expect(200)) as { body: CourierStatsResponseDto };
    expect(body.totalOrders).toBe(3);
    expect(body.totalDeliveryAmount).toBe(45);
    expect(
      body.couriers.map((c) => [c.orders, c.deliveryAmount, c.foodAmount]),
    ).toEqual([
      [2, 35, 100],
      [1, 10, 50],
    ]);
    expect(body.couriers[0]!.courierId).toBe(users.COURIER.id);
  });

  it("rejects invalid ranges and returns an empty list when nobody delivered", async () => {
    await request(server)
      .get(`${url}?fromDate=2025-03-11&toDate=2025-03-10`)
      .set(auth(Role.ADMIN))
      .expect(400);
    const { body } = (await request(server)
      .get(`${url}?fromDate=2030-01-01&toDate=2030-01-02`)
      .set(auth(Role.ADMIN))
      .expect(200)) as { body: CourierStatsResponseDto };
    expect(body.couriers).toEqual([]);
  });
});
