import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { randomUUID, randomInt } from "node:crypto";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { Role } from "../src/generated/prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import type {
  OrderResponseDto,
  DeliverySlotsResponseDto,
  OrderListResponseDto,
  ReceiptPrintPlanResponseDto,
} from "../src/orders/orders-response.dto";
import { ReceiptQueueService } from "../src/orders/receipt-queue.service";

const orderBody = (response: { body: unknown }) =>
  response.body as OrderResponseDto;

describe("scheduled customer and phone orders", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const phonePrefix = randomInt(10000, 99999);
  let originalHours:
    | { enabled: boolean; opensAt: string; closesAt: string; version: number }
    | null
    | undefined;
  let etrapId: number;
  let courierId: string;
  let customerPhone: string;
  let items: { productId: string; quantity: number }[];
  const tokens = new Map<Role, string>();
  const window = {
    deliveryWindowStartAt: "2026-11-29T13:00:00.000Z",
    deliveryWindowEndAt: "2026-11-29T14:00:00.000Z",
  };
  const payload = () => ({
    items,
    address: "LOCAL SCHEDULE TEST",
    latitude: 37.9601,
    longitude: 58.3261,
    ...window,
  });
  const post = (path: string, body: unknown, role = Role.CUSTOMER) =>
    request(server)
      .post(`/api/v1/${path}`)
      .set("Authorization", `Bearer ${tokens.get(role)}`)
      .send(body);
  const patch = (path: string, body: unknown, role: Role) =>
    request(server)
      .patch(`/api/v1/${path}`)
      .set("Authorization", `Bearer ${tokens.get(role)}`)
      .send(body);
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T04:00:00Z"));
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, "127.0.0.1");
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Parameters<typeof request>[0];
    for (const [index, role] of Object.values(Role).entries()) {
      const user = await prisma.user.create({
        data: { phone: `+99365${phonePrefix}${index}`, role },
      });
      if (role === Role.CUSTOMER) customerPhone = user.phone;
      if (role === Role.COURIER) courierId = user.id;
      tokens.set(
        role,
        await app
          .get(JwtService)
          .signAsync(
            { sub: user.id, phone: user.phone, role },
            { expiresIn: "2d" },
          ),
      );
    }
    originalHours = await prisma.orderingHoursSettings.findUnique({
      where: { id: "default" },
    });
    await prisma.orderingHoursSettings.upsert({
      where: { id: "default" },
      create: {
        id: "default",
        enabled: true,
        opensAt: "10:30",
        closesAt: "23:00",
      },
      update: { enabled: true, opensAt: "10:30", closesAt: "23:00" },
    });
    await prisma.branch.create({
      data: {
        name: "Schedule test kitchen",
        address: "Local fixture",
        latitude: 37.9601,
        longitude: 58.3261,
      },
    });
    etrapId = (
      await prisma.etrap.create({
        data: {
          nameRu: "Schedule fixture",
          nameTk: "Schedule fixture",
          price: 10,
          isDeliveryEnabled: true,
          welayat: { create: { nameRu: "Schedule", nameTk: "Schedule" } },
        },
      })
    ).id;
    items = [];
    for (const preparationMinutes of [20, 5]) {
      const product = await prisma.product.create({
        data: {
          name: `Schedule dish ${preparationMinutes}`,
          slug: randomUUID(),
          description: "Local fixture",
          price: 10,
          preparationMinutes,
          receiptPrinterIp: "192.168.1.10",
          category: {
            create: { name: "Schedule fixture", slug: randomUUID() },
          },
        },
      });
      items.push({ productId: product.id, quantity: 1 });
    }
  });
  // 10:30 in Ashgabat: opening time, so customers may create orders.
  beforeEach(() => vi.setSystemTime(new Date("2026-11-29T05:30:00Z")));
  afterAll(async () => {
    if (prisma && originalHours !== undefined) {
      if (originalHours)
        await prisma.orderingHoursSettings.update({
          where: { id: "default" },
          data: {
            enabled: originalHours.enabled,
            opensAt: originalHours.opensAt,
            closesAt: originalHours.closesAt,
            version: originalHours.version,
          },
        });
      else
        await prisma.orderingHoursSettings.deleteMany({
          where: { id: "default" },
        });
    }
    await app?.close();
    vi.useRealTimers();
  });

  it("requires authentication and offers server-owned basket-specific windows to active roles", async () => {
    await request(server)
      .post("/api/v1/orders/delivery-slots")
      .send({ items })
      .expect(401);
    for (const role of Object.values(Role)) {
      const result = await post(
        "orders/delivery-slots",
        { items },
        role,
      ).expect(200);
      expect(result.body).toMatchObject({
        timezone: "Asia/Ashgabat",
        slotMinutes: 60,
        preparationLeadMinutes: 50,
      });
      expect((result.body as DeliverySlotsResponseDto).slots).toContainEqual({
        scheduledDeliveryAt: window.deliveryWindowStartAt,
        ...window,
        preparationStartsAt: "2026-11-29T12:10:00.000Z",
      });
    }
  });
  it("prints an evening booking immediately while preserving preparation and delivery guards", async () => {
    const result = await post("orders", payload()).expect(201);
    expect(result.body).toMatchObject({
      scheduledDeliveryAt: window.deliveryWindowStartAt,
      ...window,
      status: "COOKING",
      isPreparationPending: true,
      preparationStartsAt: "2026-11-29T12:10:00.000Z",
    });
    const admin = await request(server)
      .get(`/api/v1/orders/${orderBody(result).id}`)
      .set("Authorization", `Bearer ${tokens.get(Role.ADMIN)}`)
      .expect(200);
    expect(orderBody(admin).deliveryWindowStartAt).toBe(
      window.deliveryWindowStartAt,
    );
    const printPlan = await request(server)
      .get(`/api/v1/orders/${orderBody(result).id}/receipt-print-plan`)
      .set("Authorization", `Bearer ${tokens.get(Role.ADMIN)}`)
      .expect(200);
    expect((printPlan.body as ReceiptPrintPlanResponseDto).metadata).toMatchObject({
      createdAt: orderBody(result).createdAt,
      scheduledDeliveryAt: window.deliveryWindowStartAt,
    });
    const kitchenBefore = await request(server)
      .get("/api/v1/orders?status=COOKING&search=LOCAL%20SCHEDULE%20TEST")
      .set("Authorization", `Bearer ${tokens.get(Role.COOK)}`)
      .expect(200);
    expect(
      (kitchenBefore.body as OrderListResponseDto).items.some(
        (order) => order.id === orderBody(result).id,
      ),
    ).toBe(false);
    const tasks = await prisma.receiptPrintTask.findMany({
      where: { orderId: orderBody(result).id },
      orderBy: { nextAttemptAt: "asc" },
    });
    expect(tasks.length).toBeGreaterThanOrEqual(1);
    for (const task of tasks) {
      expect((task.plan as unknown as ReceiptPrintPlanResponseDto).metadata).toMatchObject({
        createdAt: orderBody(result).createdAt,
        scheduledDeliveryAt: window.deliveryWindowStartAt,
      });
    }
    expect(
      tasks.flatMap((task) =>
        (task.plan as unknown as ReceiptPrintPlanResponseDto).jobs.flatMap(
          (job) => job.items,
        ),
      ),
    ).toHaveLength(2);
    expect(tasks.every((task) => task.nextAttemptAt <= new Date())).toBe(true);
    expect(
      await prisma.receiptPrintTask.count({
        where: {
          orderId: orderBody(result).id,
          status: "PENDING",
          nextAttemptAt: { lte: new Date() },
        },
      }),
    ).toBe(tasks.length);
    const packing = {
      version: orderBody(result).version,
      checkedItemIds: orderBody(result).items.map(
        (item: { id: string }) => item.id,
      ),
      checkedGiftIds: [],
    };
    await patch(
      `orders/${orderBody(result).id}/confirm-packing`,
      packing,
      Role.ADMIN,
    ).expect(409);
    await patch(
      `orders/${orderBody(result).id}/confirm-packing`,
      packing,
      Role.CUSTOMER,
    ).expect(403);
    await post(
      `receipt-print-tasks/orders/${orderBody(result).id}/reprint`,
      { idempotencyKey: randomUUID() },
      Role.ADMIN,
    ).expect(201);
    await post(
      `receipt-print-tasks/orders/${orderBody(result).id}/reprint`,
      { idempotencyKey: randomUUID() },
      Role.CUSTOMER,
    ).expect(403);
    vi.setSystemTime(new Date("2026-11-29T12:10:00Z"));
    const kitchenDue = await request(server)
      .get("/api/v1/orders?status=COOKING&search=LOCAL%20SCHEDULE%20TEST")
      .set("Authorization", `Bearer ${tokens.get(Role.COOK)}`)
      .expect(200);
    expect(
      (kitchenDue.body as OrderListResponseDto).items.some(
        (order) => order.id === orderBody(result).id,
      ),
    ).toBe(true);
    const ready = await patch(
      `orders/${orderBody(result).id}/confirm-packing`,
      packing,
      Role.ADMIN,
    ).expect(200);
    expect(orderBody(ready).isPreparationPending).toBe(false);
    expect(orderBody(ready).isDeliveryWindowPending).toBe(true);
    const complete = {
      version: orderBody(ready).version,
      reason: "Local scheduled delivery timing verification",
      cashReceived: true,
      courierId,
    };
    await patch(
      `orders/${orderBody(result).id}/admin-complete`,
      complete,
      Role.ADMIN,
    ).expect(409);
    await patch(
      `orders/${orderBody(result).id}/admin-complete`,
      complete,
      Role.CUSTOMER,
    ).expect(403);
    vi.setSystemTime(new Date(window.deliveryWindowStartAt));
    const completed = await patch(
      `orders/${orderBody(result).id}/admin-complete`,
      complete,
      Role.ADMIN,
    ).expect(200);
    expect(orderBody(completed).status).toBe("CASH_RETURNED");
    expect(
      await prisma.receiptPrintTask.count({
        where: {
          orderId: orderBody(result).id,
          status: "PENDING",
          nextAttemptAt: { lte: new Date() },
        },
      }),
    ).toBeGreaterThan(0);
  });
  it("uses the same timing rules for phone orders without extending creation permissions", async () => {
    for (const role of [
      Role.CUSTOMER,
      Role.COOK,
      Role.COURIER,
      Role.ACCOUNTANT,
    ])
      await post(
        "orders/assisted",
        { ...payload(), customerPhone },
        role,
      ).expect(403);
    for (const role of [Role.OPERATOR, Role.ADMIN, Role.SUPER_ADMIN]) {
      const order = orderBody(
        await post(
          "orders/assisted",
          { ...payload(), customerPhone },
          role,
        ).expect(201),
      );
      expect(order).toMatchObject({
        source: "STAFF_PHONE",
        isPreparationPending: true,
        ...window,
      });
    }
  });
  it("keeps edited receipts immediately due and refuses an edit that needs preparation in the past", async () => {
    const created = orderBody(await post("orders", payload()).expect(201));
    const edited = orderBody(
      await patch(
        `orders/${created.id}/admin-edit`,
        {
          items: [items[1]],
          address: payload().address,
          latitude: payload().latitude,
          longitude: payload().longitude,
          deliveryEtrapId: etrapId,
          version: created.version,
        },
        Role.ADMIN,
      ).expect(200),
    );
    expect(edited.preparationStartsAt).toBe("2026-11-29T12:25:00.000Z");
    const waiting = await prisma.receiptPrintTask.findMany({
      where: { orderId: created.id, status: "PENDING" },
    });
    expect(waiting.length).toBeGreaterThan(0);
    expect(waiting.every((task) => task.nextAttemptAt <= new Date())).toBe(
      true,
    );
    expect(
      waiting.flatMap((task) =>
        (task.plan as unknown as ReceiptPrintPlanResponseDto).jobs.flatMap(
          (job) => job.items.map((item) => item.id),
        ),
      ),
    ).toEqual([edited.items[0]!.id]);
    vi.setSystemTime(new Date("2026-11-29T12:20:00Z"));
    await patch(
      `orders/${created.id}/admin-edit`,
      {
        items,
        address: payload().address,
        latitude: payload().latitude,
        longitude: payload().longitude,
        deliveryEtrapId: etrapId,
        version: edited.version,
      },
      Role.ADMIN,
    ).expect(409);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: created.id } }))
        .version,
    ).toBe(edited.version);
  });
  it("accepts a single delivery time in quote, customer and assisted creation, and rejects mixed representations", async () => {
    const deliveryWindowStartAt = window.deliveryWindowStartAt;
    const exact = {
      ...payload(),
      deliveryWindowStartAt: undefined,
      deliveryWindowEndAt: undefined,
      scheduledDeliveryAt: deliveryWindowStartAt,
    };
    await post("orders/quote", {
      items,
      scheduledDeliveryAt: deliveryWindowStartAt,
    }).expect(200);
    const order = orderBody(await post("orders", exact).expect(201));
    expect(order).toMatchObject({
      scheduledDeliveryAt: deliveryWindowStartAt,
      ...window,
    });
    const assisted = orderBody(
      await post(
        "orders/assisted",
        { ...exact, customerPhone },
        Role.OPERATOR,
      ).expect(201),
    );
    expect(assisted.scheduledDeliveryAt).toBe(deliveryWindowStartAt);
    for (const created of [order, assisted]) {
      const tasks = await prisma.receiptPrintTask.findMany({
        where: { orderId: created.id },
      });
      expect(tasks.length).toBeGreaterThan(0);
      for (const task of tasks) {
        expect((task.plan as unknown as ReceiptPrintPlanResponseDto).metadata).toMatchObject({
          createdAt: created.createdAt,
          scheduledDeliveryAt: deliveryWindowStartAt,
        });
      }
    }
    await post("orders", {
      ...payload(),
      scheduledDeliveryAt: deliveryWindowStartAt,
    }).expect(400);
    for (const scheduledDeliveryAt of [
      "2026-11-29T03:00:00Z",
      "2026-11-30T13:00:00Z",
      "2026-11-29T13:15:00Z",
    ]) {
      await post("orders", { ...exact, scheduledDeliveryAt }).expect(409);
      await post("orders/quote", { items, scheduledDeliveryAt }).expect(409);
    }
    await post("orders", { ...exact, scheduledDeliveryAt: "bad-date" }).expect(
      400,
    );
    const retryBody = { ...exact, idempotencyKey: randomUUID() };
    const first = orderBody(await post("orders", retryBody).expect(201));
    expect(orderBody(await post("orders", retryBody).expect(201)).id).toBe(
      first.id,
    );
    await post("orders", {
      ...retryBody,
      scheduledDeliveryAt: "2026-11-29T14:00:00Z",
    }).expect(409);
  });
  it("reconciles already printed scheduled dishes before preparation without duplicating unchanged portions", async () => {
    const created = orderBody(await post("orders", payload()).expect(201));
    await prisma.receiptPrintTask.updateMany({
      where: { orderId: created.id },
      data: { status: "DELIVERED", attempts: 1, deliveredAt: new Date() },
    });
    const edit = (version: number, quantity: number) =>
      patch(
        `orders/${created.id}/admin-edit`,
        {
          items: [{ ...items[1], quantity }],
          address: payload().address,
          latitude: payload().latitude,
          longitude: payload().longitude,
          deliveryEtrapId: etrapId,
          version,
        },
        Role.ADMIN,
      );
    const edited = orderBody(await edit(created.version, 1).expect(200));
    const corrections = await prisma.receiptPrintTask.findMany({
      where: { orderId: created.id, status: "PENDING" },
    });
    expect(corrections).toHaveLength(1);
    expect(corrections[0]!.documentType).toBe("CANCELLATION");
    const removedId = created.items.find(
      (item) => item.productId === items[0]!.productId,
    )!.id;
    expect(
      (
        corrections[0]!.plan as unknown as ReceiptPrintPlanResponseDto
      ).jobs.flatMap((job) => job.items.map((item) => item.id)),
    ).toEqual([removedId]);
    await edit(edited.version, 2).expect(200);
    const additions = await prisma.receiptPrintTask.findMany({
      where: { orderId: created.id, status: "PENDING", documentType: "ORDER" },
    });
    expect(additions).toHaveLength(1);
    expect(additions[0]!.nextAttemptAt <= new Date()).toBe(true);
    expect(
      (
        additions[0]!.plan as unknown as ReceiptPrintPlanResponseDto
      ).jobs.flatMap((job) =>
        job.items.map((item) => ({ id: item.id, quantity: item.quantity })),
      ),
    ).toEqual([{ id: edited.items[0]!.id, quantity: 1 }]);
  });
  it("claims legacy waiting scheduled tasks now without replaying delivered or uncertain work or bypassing retry backoff", async () => {
    const order = orderBody(await post("orders", payload()).expect(201));
    // Other cases share only the isolated test database, not this queue proof.
    await prisma.receiptPrintTask.updateMany({
      where: {
        orderId: { not: order.id },
        status: { in: ["PENDING", "PROCESSING"] },
      },
      data: { status: "CANCELLED" },
    });
    await prisma.receiptPrintTask.updateMany({
      where: { orderId: order.id },
      data: { nextAttemptAt: new Date(order.preparationStartsAt!) },
    });
    const tasks = await prisma.receiptPrintTask.findMany({
      where: { orderId: order.id },
    });
    const frozen = [];
    for (const status of ["PENDING", "UNCERTAIN", "DELIVERED"] as const) {
      frozen.push(
        await prisma.receiptPrintTask.create({
          data: {
            orderId: order.id,
            eventKey: `LOCAL_FROZEN:${randomUUID()}`,
            documentType: "ORDER",
            status,
            attempts: 1,
            plan: tasks[0]!.plan!,
            nextAttemptAt: new Date(order.preparationStartsAt!),
          },
        }),
      );
    }
    const queue = app.get(ReceiptQueueService),
      station = randomUUID();
    const claimed = [];
    for (let i = 0; i < tasks.length; i++) {
      const task = (await queue.claimAgent(station)).task!;
      expect(task).toBeTruthy();
      expect(task.plan.metadata).toMatchObject({
        createdAt: order.createdAt,
        scheduledDeliveryAt: window.deliveryWindowStartAt,
      });
      claimed.push(task.id);
      await queue.acknowledgeAgent(station, task.id, {
        claimToken: task.claimToken,
        outcome: "DELIVERED",
      });
    }
    expect(new Set(claimed)).toEqual(new Set(tasks.map((task) => task.id)));
    expect((await queue.claimAgent(station)).task).toBeNull();
    for (const task of frozen)
      expect(
        await prisma.receiptPrintTask.findUniqueOrThrow({
          where: { id: task.id },
        }),
      ).toMatchObject({
        status: task.status,
        attempts: 1,
        nextAttemptAt: task.nextAttemptAt,
      });
  });
  it("does not postpone preparation again after cooking has started", async () => {
    const created = orderBody(await post("orders", payload()).expect(201));
    vi.setSystemTime(new Date(created.preparationStartsAt!));
    const edited = orderBody(
      await patch(
        `orders/${created.id}/admin-edit`,
        {
          items: [items[1]],
          address: payload().address,
          latitude: payload().latitude,
          longitude: payload().longitude,
          deliveryEtrapId: etrapId,
          version: created.version,
        },
        Role.ADMIN,
      ).expect(200),
    );
    expect(edited.preparationStartsAt).toBe(created.preparationStartsAt);
    expect(edited.isPreparationPending).toBe(false);
  });
  it("rejects old, tomorrow, unpaired and arbitrary windows in quote and creation", async () => {
    for (const extra of [
      {
        deliveryWindowStartAt: "2026-11-29T03:00:00Z",
        deliveryWindowEndAt: "2026-11-29T04:00:00Z",
      },
      {
        deliveryWindowStartAt: "2026-11-30T13:00:00Z",
        deliveryWindowEndAt: "2026-11-30T14:00:00Z",
      },
      {
        deliveryWindowStartAt: "2026-11-29T13:15:00Z",
        deliveryWindowEndAt: "2026-11-29T14:15:00Z",
      },
    ]) {
      await post("orders", { ...payload(), ...extra }).expect(409);
      await post("orders/quote", { items, ...extra }).expect(409);
    }
    await post("orders", { ...payload(), deliveryWindowEndAt: null }).expect(
      400,
    );
    await post("orders", {
      ...payload(),
      deliveryWindowStartAt: "bad-date",
    }).expect(400);
  });
  it("keeps ASAP receipt metadata unscheduled instead of using creation time", async () => {
    vi.setSystemTime(new Date("2026-11-29T07:00:00Z"));
    const order = orderBody(await post("orders", {
      ...payload(),
      deliveryWindowStartAt: undefined,
      deliveryWindowEndAt: undefined,
    }).expect(201));
    const printPlan = await request(server)
      .get(`/api/v1/orders/${order.id}/receipt-print-plan`)
      .set("Authorization", `Bearer ${tokens.get(Role.ADMIN)}`)
      .expect(200);
    expect((printPlan.body as ReceiptPrintPlanResponseDto).metadata).toMatchObject({
      createdAt: order.createdAt,
      scheduledDeliveryAt: null,
    });
    const tasks = await prisma.receiptPrintTask.findMany({
      where: { orderId: order.id },
    });
    expect(tasks.length).toBeGreaterThan(0);
    for (const task of tasks) {
      expect((task.plan as unknown as ReceiptPrintPlanResponseDto).metadata?.scheduledDeliveryAt).toBeNull();
    }
  });

  it("applies working hours to immediate and scheduled app orders while preserving idempotent retries after a booking's time has passed", async () => {
    const immediate = {
      ...payload(),
      deliveryWindowStartAt: undefined,
      deliveryWindowEndAt: undefined,
    };
    const exact = {
      ...immediate,
      scheduledDeliveryAt: window.deliveryWindowStartAt,
    };
    // One minute before opening and exactly at closing.
    for (const closedAt of ["2026-11-29T05:29:00Z", "2026-11-29T18:00:00Z"]) {
      vi.setSystemTime(new Date(closedAt));
      for (const closed of [immediate, payload(), exact]) {
        const response = await post("orders", closed).expect(409);
        expect(response.body).toMatchObject({
          message: "Ordering is closed for the current working hours",
        });
      }
    }
    vi.setSystemTime(new Date("2026-11-29T04:00:00Z"));
    await post(
      "orders/assisted",
      { ...payload(), customerPhone },
      Role.OPERATOR,
    ).expect(201);
    vi.setSystemTime(new Date("2026-11-29T05:30:00Z"));
    const body = { ...payload(), idempotencyKey: randomUUID() };
    const first = await post("orders", body).expect(201);
    vi.setSystemTime(new Date("2026-11-29T15:00:00Z"));
    const retry = await post("orders", body).expect(201);
    expect(orderBody(retry).id).toBe(orderBody(first).id);
    expect(
      await prisma.orderCreationRequest.count({
        where: { orderId: orderBody(first).id },
      }),
    ).toBe(1);
    const conflict = {
      ...body,
      deliveryWindowStartAt: "2026-11-29T16:00:00Z",
      deliveryWindowEndAt: "2026-11-29T17:00:00Z",
    };
    await post("orders", conflict).expect(409);
    vi.setSystemTime(new Date("2026-11-29T18:30:00Z"));
    expect(orderBody(await post("orders", body).expect(201)).id).toBe(
      orderBody(first).id,
    );
  });
});
