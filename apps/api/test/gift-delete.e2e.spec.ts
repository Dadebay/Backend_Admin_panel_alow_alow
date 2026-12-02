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

describe("gift deletion", () => {
  let app: INestApplication,
    prisma: PrismaService,
    server: Parameters<typeof request>[0];
  const users = {} as Record<Role, User>;
  const tokens = {} as Record<Role, string>;
  let unusedId: string, usedId: string;
  let orderId: string;
  const auth = (role: Role) => ({ Authorization: `Bearer ${tokens[role]}` });
  const url = "/api/v1/loyalty/admin/gifts";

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
          phone: `+993650086${index.toString().padStart(2, "0")}`,
          firstName: `Gifts ${role}`,
          role,
        },
      });
      tokens[role] = await jwt.signAsync({
        sub: users[role].id,
        phone: users[role].phone,
        role,
      });
    }
    const make = (name: string) =>
      prisma.gift.create({
        data: { name, description: "x", imageUrl: "/x.png", pointsCost: 10 },
      });
    unusedId = (await make("Unused")).id;
    usedId = (await make("Used")).id;
    const order = await prisma.order.create({
      data: {
        customerId: users.CUSTOMER.id,
        status: OrderStatus.DELIVERED,
        subtotal: 10,
        total: 10,
        address: "x",
        latitude: 37.87,
        longitude: 58.31,
      },
    });
    orderId = order.id;
    await prisma.orderGift.create({
      data: {
        orderId: order.id,
        giftId: usedId,
        name: "Used",
        imageUrl: "/x.png",
        pointsCost: 10,
        quantity: 1,
        totalPoints: 10,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("deletes an unused gift for admins and audits it", async () => {
    await request(server).delete(`${url}/${unusedId}`).expect(401);
    for (const role of Object.values(Role).filter((value) => value !== Role.ADMIN && value !== Role.SUPER_ADMIN)) {
      await request(server).delete(`${url}/${unusedId}`).set(auth(role)).expect(403);
    }
    await request(server)
      .delete(`${url}/${unusedId}`)
      .set(auth(Role.ADMIN))
      .expect(204);
    expect(
      await prisma.gift.findUnique({ where: { id: unusedId } }),
    ).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: { action: "loyalty.gift.deleted", entityId: unusedId },
      }),
    ).toBe(1);
    await request(server)
      .delete(`${url}/${unusedId}`)
      .set(auth(Role.ADMIN))
      .expect(404);
  });

  it("refuses to delete a gift that is already in an order", async () => {
    await request(server)
      .delete(`${url}/${usedId}`)
      .set(auth(Role.ADMIN))
      .expect(409);
    expect(
      await prisma.gift.findUnique({ where: { id: usedId } }),
    ).not.toBeNull();
  });

  it("returns a conflict when an order reserves the gift while deletion is waiting", async () => {
    const gift = await prisma.gift.create({ data: {
      name: "Concurrent reservation", description: "x", imageUrl: "/x.png", pointsCost: 10,
    } });
    let locked!: () => void, release!: () => void;
    const ready = new Promise<void>((resolve) => { locked = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const reserving = prisma.$transaction(async (tx) => {
      // Redemption takes this same row lock before storing the order snapshot.
      await tx.gift.update({ where: { id: gift.id }, data: { version: { increment: 1 } } });
      locked();
      await gate;
      await tx.orderGift.create({ data: {
        orderId, giftId: gift.id, name: gift.name, imageUrl: gift.imageUrl,
        pointsCost: 10, quantity: 1, totalPoints: 10,
      } });
    });
    await ready;
    const deleting = request(server).delete(`${url}/${gift.id}`).set(auth(Role.ADMIN)).then((response) => response);
    try {
      await expect.poll(async () => {
        // Inspect the isolated test database's lock wait, rather than racing a sleep.
        const [row] = await prisma.$queryRaw<{ blocked: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0
              AND query LIKE '%Gift%') AS blocked`;
        return row!.blocked;
      }, { timeout: 3000, interval: 10 }).toBe(true);
    } finally { release(); }
    await reserving;
    expect((await deleting).status).toBe(409);
    expect(await prisma.orderGift.count({ where: { giftId: gift.id } })).toBe(1);
    expect(await prisma.gift.findUnique({ where: { id: gift.id } })).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { entityId: gift.id, action: "loyalty.gift.deleted" } })).toBe(0);
  });

  it("serializes two delete requests without duplicate audits or a server error", async () => {
    const gift = await prisma.gift.create({ data: {
      name: "Concurrent delete", description: "x", imageUrl: "/x.png", pointsCost: 10,
    } });
    const replies = await Promise.all([Role.ADMIN, Role.SUPER_ADMIN].map((role) =>
      request(server).delete(`${url}/${gift.id}`).set(auth(role)),
    ));
    expect(replies.map((reply) => reply.status).sort()).toEqual([204, 404]);
    expect(await prisma.auditLog.count({ where: { entityId: gift.id, action: "loyalty.gift.deleted" } })).toBe(1);
  });
});
