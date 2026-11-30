import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import {
  AdminPage,
  OrderStatus,
  Prisma,
  Role,
  type Order,
} from "../src/generated/prisma/client";
import type { ReceiptPrintPlanResponseDto } from "../src/orders/orders-response.dto";
import { PrismaService } from "../src/prisma/prisma.service";

describe("administrator delivery fee correction", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  let productId: string;
  const users = new Map<Role, string>();
  const tokens = new Map<Role, string>();
  const reason = "Adres için teslimat ücreti doğrulandı";
  const change = (
    order: Order,
    extra: Record<string, unknown> = {},
    role = Role.ADMIN,
  ) =>
    request(server)
      .patch(`/api/v1/orders/${order.id}/delivery-fee`)
      .set({ Authorization: `Bearer ${tokens.get(role)}` })
      .send({ deliveryFee: 8.25, reason, version: order.version, ...extra });
  const create = (status: OrderStatus = OrderStatus.ASSIGNED_TO_COURIER) =>
    prisma.order.create({
      data: {
        customerId: users.get(Role.CUSTOMER)!,
        courierId: users.get(Role.COURIER)!,
        cookId: users.get(Role.COOK)!,
        status,
        subtotal: 100,
        discount: 10,
        deliveryFee: 15,
        total: 105,
        address: "Manually confirmed delivery fixture",
        addressLocationStatus: "MANUAL_UNVERIFIED",
        latitude: null,
        longitude: null,
        loyaltyPointsEarned: 7,
        packingConfirmedAt: new Date("2026-11-01T10:00:00Z"),
        assignedAt: new Date("2026-11-01T10:05:00Z"),
        customerNote: "Original note",
        items: {
          create: {
            productId,
            productName: "Snapshotted dish",
            unitPrice: 100,
            quantity: 1,
            lineTotal: 100,
          },
        },
      },
    });
  const plan = (order: Order): ReceiptPrintPlanResponseDto => ({
    orderId: order.id,
    orderNumber: order.number,
    mainCopies: 1,
    documentType: "ORDER" as ReceiptPrintPlanResponseDto["documentType"],
    cancellationReason: null,
    metadata: null,
    summary: {
      subtotal: 100,
      discount: 10,
      deliveryFee: 15,
      total: 105,
      deliveryAreaName: null,
    },
    mainJob: {
      printerIp: "192.168.0.86",
      printerPort: 80,
      transport: "JSPEED_HTTP",
      items: [],
    },
    jobs: [],
    unassignedItems: [],
  });
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, "127.0.0.1");
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Parameters<typeof request>[0];
    for (const [i, role] of Object.values(Role).entries()) {
      const user = await prisma.user.create({
        data: { phone: `+9936100770${i}`, role },
      });
      users.set(role, user.id);
      tokens.set(
        role,
        await app
          .get(JwtService)
          .signAsync({ sub: user.id, phone: user.phone, role }),
      );
    }
    productId = (
      await prisma.product.create({
        data: {
          name: "Current catalog dish",
          slug: `fee-${randomUUID()}`,
          description: "Fixture",
          price: 200,
          category: {
            create: { name: "Fee fixture", slug: `fee-${randomUUID()}` },
          },
        },
      })
    ).id;
  });
  afterAll(async () => {
    if (prisma) {
      await prisma.receiptPrintTask.deleteMany({
        where: { order: { customerId: users.get(Role.CUSTOMER)! } },
      });
      await prisma.order.deleteMany({
        where: { customerId: users.get(Role.CUSTOMER)! },
      });
      await prisma.product.update({
        where: { id: productId },
        data: { isActive: false },
      });
      await prisma.user.updateMany({
        where: { id: { in: [...users.values()] } },
        data: { isActive: false },
      });
    }
    await app?.close();
  });

  it("denies unauthenticated clients and every forbidden role, including expanded page grants", async () => {
    const order = await create();
    for (const role of Object.values(Role).filter(
      (value) => ![Role.OPERATOR, Role.ADMIN, Role.SUPER_ADMIN].includes(value),
    )) {
      const previous = await prisma.adminRolePageAccess.findUnique({
        where: { role },
      });
      try {
        if (role !== Role.CUSTOMER)
          await prisma.adminRolePageAccess.upsert({
            where: { role },
            create: { role, allowedPages: [AdminPage.ORDERS] },
            update: { allowedPages: [AdminPage.ORDERS] },
          });
        await change(order, {}, role).expect(403);
      } finally {
        if (role !== Role.CUSTOMER) {
          if (previous)
            await prisma.adminRolePageAccess.update({
              where: { role },
              data: { allowedPages: previous.allowedPages },
            });
          else await prisma.adminRolePageAccess.delete({ where: { role } });
        }
      }
    }
    await request(server)
      .patch(`/api/v1/orders/${order.id}/delivery-fee`)
      .send({ deliveryFee: 8, reason, version: 1 })
      .expect(401);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: order.id } }))
        .version,
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { entityId: order.id, action: "order.admin-edited" },
      }),
    ).toBe(0);
  });

  it("corrects zero and decimal fees in every editable status without repricing food or changing packing and assignment", async () => {
    for (const actor of [Role.OPERATOR, Role.ADMIN, Role.SUPER_ADMIN]) {
      for (const [i, status] of [
        OrderStatus.COOKING,
        OrderStatus.READY,
        OrderStatus.ASSIGNED_TO_COURIER,
      ].entries()) {
        const order = await create(status);
        const before = await prisma.order.findUniqueOrThrow({
          where: { id: order.id },
          include: { items: true },
        });
        const deliveryFee = [0, 8.25, 22.1][i]!;
        const response = await change(
          order,
          { deliveryFee, reason: `  ${reason}  ` },
          actor,
        ).expect(200);
        expect(response.body).toMatchObject({
          deliveryFee,
          total: 90 + deliveryFee,
          subtotal: 100,
          discount: 10,
          version: 2,
          status,
          courierId: order.courierId,
          cookId: order.cookId,
          latitude: null,
          longitude: null,
          customerNote: "Original note",
          packingConfirmedAt: order.packingConfirmedAt!.toISOString(),
        });
        const after = await prisma.order.findUniqueOrThrow({
          where: { id: order.id },
          include: { items: true },
        });
        expect(after.items).toEqual(before.items);
        expect(after.assignedAt).toEqual(before.assignedAt);
        expect(after.loyaltyPointsEarned).toEqual(before.loyaltyPointsEarned);
        expect(
          await prisma.orderTransition.count({ where: { orderId: order.id } }),
        ).toBe(0);
        const audit = await prisma.auditLog.findFirstOrThrow({
          where: { entityId: order.id, action: "order.admin-edited" },
        });
        expect(audit.actorId).toBe(users.get(actor));
        expect(audit.metadata).toMatchObject({
          change: "DELIVERY_FEE",
          reason,
          before: { deliveryFee: 15, total: 105, version: 1 },
          after: { deliveryFee, total: 90 + deliveryFee, version: 2 },
          itemsChanged: false,
        });
      }
    }
  });

  it("does not grant operators full content editing", async () => {
    const order = await create();
    await change(order, {}, Role.OPERATOR).expect(200);
    await request(server)
      .patch(`/api/v1/orders/${order.id}/admin-edit`)
      .set({ Authorization: `Bearer ${tokens.get(Role.OPERATOR)}` })
      .send({
        version: 2,
        items: [{ productId, quantity: 1 }],
        deliveryEtrapId: 1,
        address: "Edited address",
        latitude: 37.95,
        longitude: 58.38,
      })
      .expect(403);
    const result = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(result.address).toBe(order.address);
    expect(result.version).toBe(2);
  });

  it("rejects invalid money, missing reason, forged totals and invalid versions atomically", async () => {
    const order = await create();
    for (const extra of [
      { deliveryFee: -1 },
      { deliveryFee: 10000.01 },
      { deliveryFee: 1.001 },
      { deliveryFee: "8" },
      { deliveryFee: null },
      { deliveryFee: undefined },
      { reason: undefined },
      { reason: null },
      { reason: "    " },
      { reason: "a".repeat(201) },
      { version: 0 },
      { version: 1.2 },
      { version: null },
      { total: 1 },
      { subtotal: 1 },
    ])
      await change(order, extra).expect(400);
    expect(
      (
        await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
      ).deliveryFee.toNumber(),
    ).toBe(15);
    expect(
      await prisma.auditLog.count({
        where: { entityId: order.id, action: "order.admin-edited" },
      }),
    ).toBe(0);
  });

  it("forbids every post-pickup and terminal status and detects stale or simultaneous updates", async () => {
    for (const status of Object.values(OrderStatus).filter(
      (value) =>
        ![
          OrderStatus.COOKING,
          OrderStatus.READY,
          OrderStatus.ASSIGNED_TO_COURIER,
        ].includes(value),
    )) {
      const order = await create(status);
      for (const role of [Role.OPERATOR, Role.ADMIN, Role.SUPER_ADMIN])
        await change(order, {}, role).expect(403);
    }
    const order = await create();
    await change(order, { version: 99 }).expect(409);
    const outcomes = await Promise.all([
      change(order, { deliveryFee: 8 }),
      change(order, { deliveryFee: 9 }),
    ]);
    expect(outcomes.map((response) => response.status).sort()).toEqual([
      200, 409,
    ]);
    expect(
      await prisma.auditLog.count({
        where: { entityId: order.id, action: "order.admin-edited" },
      }),
    ).toBe(1);
    await change({ ...order, id: randomUUID() }).expect(404);
  });

  it("updates only unattempted receipt snapshots and replaces failed main copies while preserving printed evidence", async () => {
    const order = await create();
    const frozen = plan(order);
    const pending = await prisma.receiptPrintTask.create({
      data: {
        orderId: order.id,
        eventKey: randomUUID(),
        documentType: "ORDER",
        plan: frozen as unknown as Prisma.InputJsonValue,
      },
    });
    const printed = await prisma.receiptPrintTask.create({
      data: {
        orderId: order.id,
        eventKey: randomUUID(),
        documentType: "ORDER",
        status: "DELIVERED",
        attempts: 1,
        plan: frozen as unknown as Prisma.InputJsonValue,
      },
    });
    const failed = await prisma.receiptPrintTask.create({
      data: {
        orderId: order.id,
        eventKey: randomUUID(),
        documentType: "ORDER",
        status: "FAILED",
        attempts: 1,
        plan: frozen as unknown as Prisma.InputJsonValue,
      },
    });
    await change(order).expect(200);
    expect(
      (
        await prisma.receiptPrintTask.findUniqueOrThrow({
          where: { id: pending.id },
        })
      ).plan,
    ).toMatchObject({ summary: { deliveryFee: 8.25, total: 98.25 } });
    expect(
      (
        await prisma.receiptPrintTask.findUniqueOrThrow({
          where: { id: printed.id },
        })
      ).plan,
    ).toEqual(frozen);
    expect(
      await prisma.receiptPrintTask.findUniqueOrThrow({
        where: { id: failed.id },
      }),
    ).toMatchObject({ status: "CANCELLED", plan: frozen });
    expect(
      await prisma.receiptPrintTask.findFirstOrThrow({
        where: {
          orderId: order.id,
          eventKey: { startsWith: "DELIVERY_FEE_CORRECTED:" },
        },
      }),
    ).toMatchObject({
      status: "PENDING",
      attempts: 0,
      plan: { summary: { deliveryFee: 8.25, total: 98.25 } },
    });
  });

  it("leaves all amounts and audit untouched while a main receipt is printing or uncertain", async () => {
    for (const status of ["PROCESSING", "UNCERTAIN", "PENDING"] as const) {
      const order = await create();
      await prisma.receiptPrintTask.create({
        data: {
          orderId: order.id,
          eventKey: randomUUID(),
          documentType: "ORDER",
          status,
          attempts: 1,
          plan: plan(order) as unknown as Prisma.InputJsonValue,
        },
      });
      await change(order).expect(409);
      expect(
        (await prisma.order.findUniqueOrThrow({ where: { id: order.id } }))
          .version,
      ).toBe(1);
      expect(
        await prisma.auditLog.count({
          where: { entityId: order.id, action: "order.admin-edited" },
        }),
      ).toBe(0);
    }
  });
});
