import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { Client } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { OrderStatus, Role } from "../src/generated/prisma/client";
import type { OrderResponseDto } from "../src/orders/orders-response.dto";
import { PrismaService } from "../src/prisma/prisma.service";

describe("delivered-order ratings through HTTP and PostgreSQL", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  let productId: string;
  let customerId: string;
  let courierId: string;
  let otherToken: string;
  let branchId: string;
  let originalHoursEnabled: boolean | undefined;
  const userIds: string[] = [];
  const tokens = new Map<Role, string>();
  const auth = (role = Role.CUSTOMER) => ({
    Authorization: `Bearer ${tokens.get(role)}`,
  });
  const rate = (id: string, body: unknown, role = Role.CUSTOMER) =>
    request(server)
      .post(`/api/v1/orders/${id}/rating`)
      .set(auth(role))
      .send(body);

  beforeAll(async () => {
    expect(new URL(process.env.DATABASE_URL!).pathname).toBe("/alofood_test");
    expect(new URL(process.env.REDIS_URL!).pathname).toBe("/15");
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, "127.0.0.1");
    server = app.getHttpServer() as Parameters<typeof request>[0];
    prisma = app.get(PrismaService);
    const jwt = app.get(JwtService);
    for (const [index, role] of [
      ...Object.values(Role),
      Role.CUSTOMER,
    ].entries()) {
      const user = await prisma.user.create({
        data: { phone: `+99363019${String(index).padStart(3, "0")}`, role },
      });
      const token = await jwt.signAsync({
        sub: user.id,
        role,
        phone: user.phone,
      });
      userIds.push(user.id);
      if (tokens.has(role)) otherToken = token;
      else tokens.set(role, token);
      if (role === Role.CUSTOMER && !customerId) customerId = user.id;
      if (role === Role.COURIER) courierId = user.id;
    }
    originalHoursEnabled = (
      await prisma.orderingHoursSettings.findUnique({
        where: { id: "default" },
      })
    )?.enabled;
    await prisma.orderingHoursSettings.upsert({
      where: { id: "default" },
      create: { id: "default", enabled: false },
      update: { enabled: false },
    });
    branchId = (
      await prisma.branch.create({
        data: {
          name: "LOCAL rating kitchen",
          address: "LOCAL QA",
          latitude: 37.95,
          longitude: 58.38,
        },
      })
    ).id;
    productId = (
      await prisma.product.create({
        data: {
          name: "LOCAL rating dish",
          slug: randomUUID(),
          description: "Isolated rating fixture",
          price: 10,
          category: {
            create: { name: "LOCAL rating category", slug: randomUUID() },
          },
        },
      })
    ).id;
  });

  afterAll(async () => {
    try {
      if (branchId)
        await prisma.branch.update({
          where: { id: branchId },
          data: { isActive: false },
        });
      if (productId)
        await prisma.product.update({
          where: { id: productId },
          data: { isActive: false },
        });
      if (prisma) {
        await prisma.user.updateMany({
          where: { id: { in: userIds } },
          data: { isActive: false },
        });
        if (originalHoursEnabled === undefined)
          await prisma.orderingHoursSettings.deleteMany({
            where: { id: "default" },
          });
        else
          await prisma.orderingHoursSettings.update({
            where: { id: "default" },
            data: { enabled: originalHoursEnabled },
          });
      }
    } finally {
      await app?.close();
    }
  });

  async function create() {
    const response = await request(server)
      .post("/api/v1/orders")
      .set(auth())
      .send({
        items: [{ productId, quantity: 1 }],
        address: "LOCAL rating test",
        latitude: 37.95,
        longitude: 58.38,
      })
      .expect(201);
    return response.body as OrderResponseDto;
  }

  async function deliver(order: OrderResponseDto) {
    let response = await request(server)
      .patch(`/api/v1/orders/${order.id}/confirm-packing`)
      .set(auth(Role.ADMIN))
      .send({
        version: order.version,
        checkedItemIds: order.items.map((item) => item.id),
      })
      .expect(200);
    response = await request(server)
      .patch(`/api/v1/orders/${order.id}/assign-courier`)
      .set(auth(Role.ADMIN))
      .send({ version: (response.body as OrderResponseDto).version, courierId })
      .expect(200);
    for (const status of [
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERED,
    ]) {
      response = await request(server)
        .patch(`/api/v1/orders/${order.id}/transition`)
        .set(auth(Role.COURIER))
        .send({ version: (response.body as OrderResponseDto).version, status })
        .expect(200);
    }
    return response.body as OrderResponseDto;
  }

  it("rejects guests, other owners, non-customer roles and every undelivered status", async () => {
    const order = await create();
    await request(server)
      .post(`/api/v1/orders/${order.id}/rating`)
      .send({ score: 5 })
      .expect(401);
    await request(server)
      .post(`/api/v1/orders/${order.id}/rating`)
      .set({ Authorization: `Bearer ${otherToken}` })
      .send({ score: 5 })
      .expect(403);
    for (const role of Object.values(Role).filter(
      (role) => role !== Role.CUSTOMER,
    )) {
      await rate(order.id, { score: 5 }, role).expect(403);
    }
    for (const status of [
      OrderStatus.COOKING,
      OrderStatus.READY,
      OrderStatus.ASSIGNED_TO_COURIER,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.CANCELLED,
    ]) {
      // Isolated fixtures only: the successful delivery path below uses real transitions.
      await prisma.order.update({ where: { id: order.id }, data: { status } });
      await rate(order.id, { score: 5 }).expect(409);
    }
    expect(await prisma.rating.count({ where: { orderId: order.id } })).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { entityId: order.id, action: "order.rated" },
      }),
    ).toBe(0);
    await rate(randomUUID(), { score: 5 }).expect(404);
    await rate("not-a-uuid", { score: 5 }).expect(400);
  });

  it("delivers through the real workflow, saves five stars once and reloads detail/history", async () => {
    const order = await deliver(await create());
    expect(order.status).toBe(OrderStatus.DELIVERED);
    expect(order.rating).toBeNull();
    const response = await rate(order.id, {
      score: 5,
      comment: "Delivered safely",
    }).expect(201);
    expect(response.body).toMatchObject({
      orderId: order.id,
      customerId,
      score: 5,
      comment: "Delivered safely",
    });
    const saved = await prisma.rating.findUniqueOrThrow({
      where: { orderId: order.id },
    });
    expect(saved).toMatchObject({
      customerId,
      score: 5,
      comment: "Delivered safely",
    });
    expect(
      await prisma.auditLog.count({
        where: {
          entityId: order.id,
          actorId: customerId,
          action: "order.rated",
        },
      }),
    ).toBe(1);
    for (const score of [5, 4]) await rate(order.id, { score }).expect(409);
    const detail = await request(server)
      .get(`/api/v1/orders/${order.id}`)
      .set(auth())
      .expect(200);
    expect((detail.body as OrderResponseDto).rating).toMatchObject({
      id: saved.id,
      score: 5,
      comment: "Delivered safely",
    });
    const history = await request(server)
      .get("/api/v1/orders")
      .set(auth())
      .expect(200);
    expect(
      (history.body as { items: OrderResponseDto[] }).items,
    ).toContainEqual(
      expect.objectContaining({
        id: order.id,
        rating: expect.objectContaining({ score: 5 }) as unknown,
      }),
    );
    expect(await prisma.rating.count({ where: { orderId: order.id } })).toBe(1);
  });

  it("validates integer 1–5 scores and bounded optional comments without side effects", async () => {
    const order = await deliver(await create());
    for (const body of [
      {},
      { score: 0 },
      { score: 6 },
      { score: 4.5 },
      { score: "5" },
      { score: null },
      { score: true },
      { score: 5, comment: 42 },
      { score: 5, comment: "x".repeat(1001) },
      { score: 5, customerId },
    ]) {
      await rate(order.id, body).expect(400);
    }
    expect(await prisma.rating.count({ where: { orderId: order.id } })).toBe(0);
    await rate(order.id, { score: 1, comment: "x".repeat(1000) }).expect(201);
    for (const [index, score] of [2, 3, 4, 5].entries()) {
      const next = await deliver(await create());
      if (index > 0)
        await prisma.order.update({
          where: { id: next.id },
          data: {
            status:
              index === 1 ? OrderStatus.CASH_RETURNED : OrderStatus.RECONCILED,
          },
        });
      await rate(next.id, { score }).expect(201);
      expect(
        (await prisma.rating.findUniqueOrThrow({ where: { orderId: next.id } }))
          .score,
      ).toBe(score);
    }
  });

  it("commits one rating and audit for simultaneous submissions", async () => {
    const order = await deliver(await create());
    const responses = await Promise.all([
      rate(order.id, { score: 5 }),
      rate(order.id, { score: 4 }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    const winner = responses.find((response) => response.status === 201)!;
    expect(
      await prisma.rating.findUniqueOrThrow({ where: { orderId: order.id } }),
    ).toMatchObject({
      id: (winner.body as { id: string }).id,
      score: (winner.body as { score: number }).score,
    });
    expect(await prisma.rating.count({ where: { orderId: order.id } })).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { entityId: order.id, action: "order.rated" },
      }),
    ).toBe(1);
  });

  it("rechecks delivery eligibility after a concurrent cancellation commits", async () => {
    const order = await deliver(await create());
    const writer = new Client({ connectionString: process.env.DATABASE_URL });
    const observer = new Client({ connectionString: process.env.DATABASE_URL });
    await writer.connect();
    await observer.connect();
    let pending: Promise<request.Response> | undefined;
    try {
      await writer.query("BEGIN");
      const pid = (
        await writer.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")
      ).rows[0].pid;
      // Hold the row as a cancellation would, so the old pre-transaction
      // eligibility read sees DELIVERED while the subsequent insert waits.
      await writer.query(
        'SELECT id FROM "Order" WHERE id = $1::uuid FOR UPDATE',
        [order.id],
      );
      pending = rate(order.id, { score: 5 }).then((response) => response);
      const deadline = Date.now() + 5_000;
      let blocked = false;
      while (Date.now() < deadline) {
        const result = await observer.query<{ blocked: boolean }>(
          "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))) AS blocked",
          [pid],
        );
        if (result.rows[0].blocked) {
          blocked = true;
          break;
        }
        await new Promise<void>((done) => setTimeout(done, 10));
      }
      expect(blocked).toBe(true);
      await writer.query(
        'UPDATE "Order" SET status = $1, version = version + 1 WHERE id = $2::uuid',
        [OrderStatus.CANCELLED, order.id],
      );
      await writer.query("COMMIT");
      expect((await pending).status).toBe(409);
      expect(await prisma.rating.count({ where: { orderId: order.id } })).toBe(
        0,
      );
      expect(
        await prisma.auditLog.count({
          where: { entityId: order.id, action: "order.rated" },
        }),
      ).toBe(0);
    } finally {
      await writer.query("ROLLBACK");
      await pending;
      await writer.end();
      await observer.end();
    }
  });

  it.skipIf(process.env.RATING_FLUTTER_QA_ENABLED !== "1")(
    "runs Flutter stars against this isolated HTTP listener and checks PostgreSQL",
    async () => {
      const folder = await mkdtemp(join(tmpdir(), "a7-rating-qa-"));
      try {
        const fixture = join(folder, "defines.json");
        await writeFile(
          fixture,
          JSON.stringify({
            API_BASE_URL: `${await app.getUrl()}/api/v1/`,
            RATING_QA_ENABLED: "true",
            RATING_QA_FIXTURE: JSON.stringify({
              customerToken: tokens.get(Role.CUSTOMER),
              adminToken: tokens.get(Role.ADMIN),
              courierToken: tokens.get(Role.COURIER),
              courierId,
              productId,
            }),
          }),
          { mode: 0o600 },
        );
        const running = promisify(execFile)(
          "flutter",
          [
            "test",
            "test/order_rating_live_test.dart",
            `--dart-define-from-file=${fixture}`,
          ],
          {
            cwd: resolve("../../../A7-TAGAM-food-delivery"),
            timeout: 120_000,
            maxBuffer: 4_000_000,
          },
        );
        running.child.stdout?.on("data", (chunk: Buffer) => {
          process.stdout.write(chunk);
        });
        const result = await running;
        expect(result.stdout).toContain("All tests passed!");
        const order = await prisma.order.findFirstOrThrow({
          where: { customerId, customerNote: "LOCAL_RATING_FLUTTER_PROOF" },
          include: { rating: true },
        });
        expect(order.status).toBe(OrderStatus.DELIVERED);
        expect(order.rating).toMatchObject({ score: 5, customerId });
        expect(
          await prisma.auditLog.count({
            where: { entityId: order.id, action: "order.rated" },
          }),
        ).toBe(1);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    },
    150_000,
  );
});
