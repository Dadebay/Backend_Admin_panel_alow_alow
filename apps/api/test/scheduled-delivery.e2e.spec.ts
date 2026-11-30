import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { randomUUID, randomInt } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { Role } from "../src/generated/prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import type { OrderResponseDto, DeliverySlotsResponseDto, OrderListResponseDto } from "../src/orders/orders-response.dto";

const orderBody = (response: { body: unknown }) => response.body as OrderResponseDto;

describe("scheduled customer and phone orders", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const phonePrefix = randomInt(10000, 99999);
  let originalHours: { enabled: boolean; opensAt: string; closesAt: string; version: number } | null | undefined;
  let etrapId: number;
  let courierId: string;
  let customerPhone: string;
  let items: { productId: string; quantity: number }[];
  const tokens = new Map<Role, string>();
  const window = { deliveryWindowStartAt: "2026-11-29T13:00:00.000Z", deliveryWindowEndAt: "2026-11-29T14:00:00.000Z" };
  const payload = () => ({ items, address: "LOCAL SCHEDULE TEST", latitude: 37.9601, longitude: 58.3261, ...window });
  const post = (path: string, body: unknown, role = Role.CUSTOMER) => request(server).post(`/api/v1/${path}`).set("Authorization", `Bearer ${tokens.get(role)}`).send(body);
  const patch = (path: string, body: unknown, role: Role) => request(server).patch(`/api/v1/${path}`).set("Authorization", `Bearer ${tokens.get(role)}`).send(body);
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T04:00:00Z"));
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication(); configureApp(app); await app.init();
    prisma = app.get(PrismaService); server = app.getHttpServer() as Parameters<typeof request>[0];
    for (const [index, role] of Object.values(Role).entries()) {
      const user = await prisma.user.create({ data: { phone: `+99365${phonePrefix}${index}`, role } });
      if (role === Role.CUSTOMER) customerPhone = user.phone;
      if (role === Role.COURIER) courierId = user.id;
    tokens.set(role, await app.get(JwtService).signAsync({ sub: user.id, phone: user.phone, role }, { expiresIn: "2d" }));
    }
    originalHours = await prisma.orderingHoursSettings.findUnique({ where: { id: "default" } });
    await prisma.orderingHoursSettings.upsert({ where: { id: "default" }, create: { id: "default", enabled: true, opensAt: "10:30", closesAt: "23:00" }, update: { enabled: true, opensAt: "10:30", closesAt: "23:00" } });
    await prisma.branch.create({ data: { name: "Schedule test kitchen", address: "Local fixture", latitude: 37.9601, longitude: 58.3261 } });
    etrapId = (await prisma.etrap.create({ data: { nameRu: "Schedule fixture", nameTk: "Schedule fixture", price: 10, isDeliveryEnabled: true, welayat: { create: { nameRu: "Schedule", nameTk: "Schedule" } } } })).id;
    items = [];
    for (const preparationMinutes of [20, 5]) {
      const product = await prisma.product.create({ data: { name: `Schedule dish ${preparationMinutes}`, slug: randomUUID(), description: "Local fixture", price: 10, preparationMinutes, receiptPrinterIp: "192.168.1.10", category: { create: { name: "Schedule fixture", slug: randomUUID() } } } });
      items.push({ productId: product.id, quantity: 1 });
    }
  });
  beforeEach(() => vi.setSystemTime(new Date("2026-11-29T04:00:00Z")));
  afterAll(async () => {
    if (prisma && originalHours !== undefined) {
      if (originalHours) await prisma.orderingHoursSettings.update({ where: { id: "default" }, data: { enabled: originalHours.enabled, opensAt: originalHours.opensAt, closesAt: originalHours.closesAt, version: originalHours.version } });
      else await prisma.orderingHoursSettings.deleteMany({ where: { id: "default" } });
    }
    await app?.close(); vi.useRealTimers();
  });

  it("requires authentication and offers server-owned basket-specific windows to active roles", async () => {
    await request(server).post("/api/v1/orders/delivery-slots").send({ items }).expect(401);
    for (const role of Object.values(Role)) {
      const result = await post("orders/delivery-slots", { items }, role).expect(200);
      expect(result.body).toMatchObject({ timezone: "Asia/Ashgabat", slotMinutes: 60, preparationLeadMinutes: 50 });
      expect((result.body as DeliverySlotsResponseDto).slots).toContainEqual({ ...window, preparationStartsAt: "2026-11-29T12:10:00.000Z" });
    }
  });
  it("stores a morning booking for evening even before opening, exposes it to admin, and delays every print task", async () => {
    const result = await post("orders", payload()).expect(201);
    expect(result.body).toMatchObject({ ...window, status: "COOKING", isPreparationPending: true, preparationStartsAt: "2026-11-29T12:10:00.000Z" });
    const admin = await request(server).get(`/api/v1/orders/${orderBody(result).id}`).set("Authorization", `Bearer ${tokens.get(Role.ADMIN)}`).expect(200);
    expect(orderBody(admin).deliveryWindowStartAt).toBe(window.deliveryWindowStartAt);
    const kitchenBefore = await request(server).get("/api/v1/orders?status=COOKING&search=LOCAL%20SCHEDULE%20TEST").set("Authorization", `Bearer ${tokens.get(Role.COOK)}`).expect(200);
    expect((kitchenBefore.body as OrderListResponseDto).items.some((order) => order.id === orderBody(result).id)).toBe(false);
    const tasks = await prisma.receiptPrintTask.findMany({ where: { orderId: orderBody(result).id }, orderBy: { nextAttemptAt: "asc" } });
    expect(tasks.length).toBeGreaterThanOrEqual(2);
    expect(tasks.every((task) => task.nextAttemptAt >= new Date("2026-11-29T12:10:00Z"))).toBe(true);
    expect(tasks.some((task) => task.nextAttemptAt.toISOString() === "2026-11-29T12:25:00.000Z")).toBe(true);
    expect(await prisma.receiptPrintTask.count({ where: { orderId: orderBody(result).id, status: "PENDING", nextAttemptAt: { lte: new Date() } } })).toBe(0);
    const packing = { version: orderBody(result).version, checkedItemIds: orderBody(result).items.map((item: { id: string }) => item.id), checkedGiftIds: [] };
    await patch(`orders/${orderBody(result).id}/confirm-packing`, packing, Role.ADMIN).expect(409);
    await patch(`orders/${orderBody(result).id}/confirm-packing`, packing, Role.CUSTOMER).expect(403);
    await post(`receipt-print-tasks/orders/${orderBody(result).id}/reprint`, { idempotencyKey: randomUUID() }, Role.ADMIN).expect(409);
    vi.setSystemTime(new Date("2026-11-29T12:10:00Z"));
    const kitchenDue = await request(server).get("/api/v1/orders?status=COOKING&search=LOCAL%20SCHEDULE%20TEST").set("Authorization", `Bearer ${tokens.get(Role.COOK)}`).expect(200);
    expect((kitchenDue.body as OrderListResponseDto).items.some((order) => order.id === orderBody(result).id)).toBe(true);
    const ready = await patch(`orders/${orderBody(result).id}/confirm-packing`, packing, Role.ADMIN).expect(200);
    expect(orderBody(ready).isPreparationPending).toBe(false);
    expect(orderBody(ready).isDeliveryWindowPending).toBe(true);
    const complete = { version: orderBody(ready).version, reason: "Local scheduled delivery timing verification", cashReceived: true, courierId };
    await patch(`orders/${orderBody(result).id}/admin-complete`, complete, Role.ADMIN).expect(409);
    await patch(`orders/${orderBody(result).id}/admin-complete`, complete, Role.CUSTOMER).expect(403);
    vi.setSystemTime(new Date(window.deliveryWindowStartAt));
    const completed = await patch(`orders/${orderBody(result).id}/admin-complete`, complete, Role.ADMIN).expect(200);
    expect(orderBody(completed).status).toBe("CASH_RETURNED");
    expect(await prisma.receiptPrintTask.count({ where: { orderId: orderBody(result).id, status: "PENDING", nextAttemptAt: { lte: new Date() } } })).toBeGreaterThan(0);
  });
  it("uses the same timing rules for phone orders without extending creation permissions", async () => {
    for (const role of [Role.CUSTOMER, Role.COOK, Role.COURIER, Role.ACCOUNTANT]) await post("orders/assisted", { ...payload(), customerPhone }, role).expect(403);
    for (const role of [Role.OPERATOR, Role.ADMIN, Role.SUPER_ADMIN]) {
      const order = orderBody(await post("orders/assisted", { ...payload(), customerPhone }, role).expect(201));
      expect(order).toMatchObject({ source: "STAFF_PHONE", isPreparationPending: true, ...window });
    }
  });
  it("reschedules waiting receipts on item edits and refuses an edit that needs preparation in the past", async () => {
    const created = orderBody(await post("orders", payload()).expect(201));
    const originalTasks = await prisma.receiptPrintTask.findMany({ where: { orderId: created.id } });
    const edited = orderBody(await patch(`orders/${created.id}/admin-edit`, { items: [items[1]], address: payload().address, latitude: payload().latitude, longitude: payload().longitude, deliveryEtrapId: etrapId, version: created.version }, Role.ADMIN).expect(200));
    expect(edited.preparationStartsAt).toBe("2026-11-29T12:25:00.000Z");
    expect(await prisma.receiptPrintTask.count({ where: { id: { in: originalTasks.map((task) => task.id) }, status: "CANCELLED" } })).toBe(originalTasks.length);
    const waiting = await prisma.receiptPrintTask.findMany({ where: { orderId: created.id, status: "PENDING" } });
    expect(waiting.length).toBeGreaterThan(0);
    expect(waiting.every((task) => task.nextAttemptAt >= new Date(edited.preparationStartsAt!))).toBe(true);
    vi.setSystemTime(new Date("2026-11-29T12:20:00Z"));
    await patch(`orders/${created.id}/admin-edit`, { items, address: payload().address, latitude: payload().latitude, longitude: payload().longitude, deliveryEtrapId: etrapId, version: edited.version }, Role.ADMIN).expect(409);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: created.id } })).version).toBe(edited.version);
  });
  it("does not postpone preparation again after cooking has started", async () => {
    const created = orderBody(await post("orders", payload()).expect(201));
    vi.setSystemTime(new Date(created.preparationStartsAt!));
    const edited = orderBody(await patch(`orders/${created.id}/admin-edit`, { items: [items[1]], address: payload().address, latitude: payload().latitude, longitude: payload().longitude, deliveryEtrapId: etrapId, version: created.version }, Role.ADMIN).expect(200));
    expect(edited.preparationStartsAt).toBe(created.preparationStartsAt);
    expect(edited.isPreparationPending).toBe(false);
  });
  it("rejects old, tomorrow, unpaired and arbitrary windows in quote and creation", async () => {
    for (const extra of [
      { deliveryWindowStartAt: "2026-11-29T03:00:00Z", deliveryWindowEndAt: "2026-11-29T04:00:00Z" },
      { deliveryWindowStartAt: "2026-11-30T13:00:00Z", deliveryWindowEndAt: "2026-11-30T14:00:00Z" },
      { deliveryWindowStartAt: "2026-11-29T13:15:00Z", deliveryWindowEndAt: "2026-11-29T14:15:00Z" },
    ]) {
      await post("orders", { ...payload(), ...extra }).expect(409);
      await post("orders/quote", { items, ...extra }).expect(409);
    }
    await post("orders", { ...payload(), deliveryWindowEndAt: null }).expect(400);
    await post("orders", { ...payload(), deliveryWindowStartAt: "bad-date" }).expect(400);
  });
  it("preserves immediate-order working hours and idempotent retries after a booking's time has passed", async () => {
    const immediate = { ...payload(), deliveryWindowStartAt: undefined, deliveryWindowEndAt: undefined };
    await post("orders", immediate).expect(409);
    const body = { ...payload(), idempotencyKey: randomUUID() };
    const first = await post("orders", body).expect(201);
    vi.setSystemTime(new Date("2026-11-29T15:00:00Z"));
    const retry = await post("orders", body).expect(201);
    expect(orderBody(retry).id).toBe(orderBody(first).id);
    expect(await prisma.orderCreationRequest.count({ where: { orderId: orderBody(first).id } })).toBe(1);
    const conflict = { ...body, deliveryWindowStartAt: "2026-11-29T16:00:00Z", deliveryWindowEndAt: "2026-11-29T17:00:00Z" };
    await post("orders", conflict).expect(409);
  });
});
