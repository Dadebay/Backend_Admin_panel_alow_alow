import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { Role } from "../src/generated/prisma/client";
import type {
  DeliverySlotsResponseDto,
  OrderResponseDto,
  ReceiptPrintPlanResponseDto,
} from "../src/orders/orders-response.dto";
import { PrismaService } from "../src/prisma/prisma.service";
import { validateEnv, type AppEnv } from "../src/config/env";
import { addLocalDays, localDateForInstant, localDateTime } from "../src/accounting/accounting-period";
import { OrdersService } from "../src/orders/orders.service";

// Explicit, bounded acceptance proof using the real clock, API, browser and
// standalone Go worker. Default suites skip it; only alofood_test is permitted.
describe.skipIf(process.env.SCHEDULED_LIVE_QA_ENABLED !== "1")(
  "scheduled delivery real print-agent proof",
  () => {
    let app: INestApplication | undefined;
    let sink: Server | undefined;
    let agent: ChildProcess | undefined;
    let browser: ChildProcess | undefined;
    let cleanup: (() => Promise<void>) | undefined;
    const folder = process.env.SCHEDULED_LIVE_QA_DIR ?? "";
    const streams: ReturnType<typeof createWriteStream>[] = [];
    const received: {
      at: string;
      bytes: number;
      raster: boolean;
      cut: boolean;
    }[] = [];
    const claims: number[] = [];
    const pause = (ms: number) =>
      new Promise<void>((done) => setTimeout(done, ms));
    const save = (file: string, value: unknown) =>
      writeFile(resolve(folder, file), JSON.stringify(value, null, 2), {
        mode: 0o600,
      });

    afterAll(async () => {
      browser?.kill("SIGTERM");
      agent?.kill("SIGTERM");
      await pause(300);
      await cleanup?.();
      await app?.close();
      if (sink) await new Promise<void>((done) => sink!.close(() => done()));
      for (const stream of streams) stream.end();
    });

    it("prints a planned exact-time booking immediately through the real agent", async () => {
      expect(new URL(process.env.DATABASE_URL!).pathname).toBe("/alofood_test");
      expect(new URL(process.env.REDIS_URL!).pathname).toBe("/15");
      expect(folder).toBeTruthy();
      await mkdir(folder, { recursive: true, mode: 0o700 });
      const privateIp = Object.values(networkInterfaces())
        .flat()
        .find(
          (ip) =>
            ip?.family === "IPv4" &&
            !ip.internal &&
            /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip.address),
        )?.address;
      if (!privateIp)
        throw new Error(
          "A local private IPv4 address is required for the registered printer emulator",
        );
      sink = createServer((socket) => {
        const chunks: Buffer[] = [];
        socket.on("data", (chunk: Buffer) => chunks.push(chunk));
        socket.on("end", () => {
          const bytes = Buffer.concat(chunks);
          received.push({
            at: new Date().toISOString(),
            bytes: bytes.length,
            raster: bytes.includes(Buffer.from([0x1d, 0x76, 0x30])),
            cut: bytes.includes(Buffer.from([0x1d, 0x56])),
          });
          socket.end();
          void save("printer-received.json", received);
        });
      });
      await new Promise<void>((done) => sink!.listen(0, privateIp, done));
      const endpoint = sink.address();
      if (!endpoint || typeof endpoint === "string")
        throw new Error("Printer emulator did not bind");

      const agentToken = randomBytes(32).toString("hex");
      const browserPort = process.env.SCHEDULED_LIVE_BROWSER_PORT ?? "4187";
      // Scope the dedicated key to this AppModule; other suites keep browser-bridge mode.
      const config = new ConfigService<AppEnv, true>(validateEnv({
        ...process.env,
        RECEIPT_AGENT_API_TOKEN: agentToken,
        CORS_ORIGINS: `http://127.0.0.1:${browserPort}`,
      }));
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).overrideProvider(ConfigService).useValue(config).compile();
      app = module.createNestApplication();
      configureApp(app);
      app.use((req: { url: string }, _res: unknown, next: () => void) => {
        if (req.url.endsWith("/receipt-agent/tasks/claim"))
          claims.push(Date.now());
        next();
      });
      await app.listen(0, "127.0.0.1");
      const apiBase = await app.getUrl();
      const prisma = app.get(PrismaService);
      const call = async <T>(
        path: string,
        token: string,
        body?: unknown,
      ): Promise<T> => {
        const response = await fetch(`${apiBase}/api/v1${path}`, {
          method: body ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const data: unknown = await response.json();
        if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
        return data as T;
      };
      const prefix = randomInt(1000000, 9999999);
      const customer = await prisma.user.create({
        data: {
          phone: `+993${prefix}0`,
          role: Role.CUSTOMER,
          firstName: "LOCAL SCHEDULE QA",
        },
      });
      const admin = await prisma.user.create({
        data: {
          phone: `+993${prefix}1`,
          role: Role.ADMIN,
          firstName: "LOCAL QA",
        },
      });
      const jwt = app.get(JwtService);
      const customerToken = await jwt.signAsync(
        { sub: customer.id, role: customer.role, phone: customer.phone },
        { expiresIn: "2d" },
      );
      const adminToken = await jwt.signAsync(
        { sub: admin.id, role: admin.role, phone: admin.phone },
        { expiresIn: "2d" },
      );
      const previousHours = await prisma.orderingHoursSettings.findUnique({where:{id:"default"}});
      const previousPrintSettings = await prisma.receiptPrintSettings.findUnique({where:{id:"default"}});
      const fixtureIds: {order?:string;product?:string;branch?:string;printer?:string} = {};
      cleanup = async () => {
        if (fixtureIds.order) await prisma.order.deleteMany({where:{id:fixtureIds.order}});
        if (fixtureIds.product) await prisma.product.updateMany({where:{id:fixtureIds.product},data:{isActive:false}});
        if (fixtureIds.branch) await prisma.branch.updateMany({where:{id:fixtureIds.branch},data:{isActive:false}});
        await prisma.user.updateMany({where:{id:{in:[customer.id,admin.id]}},data:{isActive:false}});
        if (previousHours) await prisma.orderingHoursSettings.update({where:{id:"default"},data:{enabled:previousHours.enabled,opensAt:previousHours.opensAt,closesAt:previousHours.closesAt,version:previousHours.version}});
        else await prisma.orderingHoursSettings.deleteMany({where:{id:"default"}});
        if (previousPrintSettings) await prisma.receiptPrintSettings.update({where:{id:"default"},data:{mainPrinterId:previousPrintSettings.mainPrinterId,mainPrinterIp:previousPrintSettings.mainPrinterIp,mainCopies:previousPrintSettings.mainCopies}});
        else await prisma.receiptPrintSettings.deleteMany({where:{id:"default"}});
        if (fixtureIds.printer) await prisma.receiptPrinter.deleteMany({where:{id:fixtureIds.printer}});
      };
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
      const branch = await prisma.branch.create({
        data: {
          name: "LOCAL QA kitchen",
          address: "LOCAL QA",
          latitude: 37.9601,
          longitude: 58.3261,
        },
      });
      fixtureIds.branch = branch.id;
      const printer = await prisma.receiptPrinter.create({
        data: {
          name: "LOCAL QA TCP emulator",
          ipAddress: privateIp,
          port: endpoint.port,
          transport: "RAW_TCP",
        },
      });
      fixtureIds.printer = printer.id;
      await prisma.receiptPrintSettings.upsert({
        where: { id: "default" },
        create: { id: "default", mainPrinterId: printer.id, mainCopies: 2 },
        update: { mainPrinterId: printer.id, mainCopies: 2 },
      });
      const product = await prisma.product.create({
        data: {
          name: "LOCAL scheduled test meal",
          slug: randomUUID(),
          description: "Isolated QA fixture",
          price: 10,
          receiptPrinter: { connect: { id: printer.id } },
          category: { create: { name: "LOCAL QA", slug: randomUUID() } },
        },
      });
      const items = [{ productId: product.id, quantity: 1 }];
      fixtureIds.product = product.id;
      const offered = await call<DeliverySlotsResponseDto>(
        "/orders/delivery-slots",
        customerToken,
        { items },
      );
      // After today's last slot, seed only a saved future booking. The real-clock
      // agent/HTTP/browser proof stays identical; same-day creation is covered
      // through POST below when available, and in scheduled-delivery.e2e.spec.ts.
      const window = offered.slots[0] ?? {
        scheduledDeliveryAt: localDateTime(addLocalDays(localDateForInstant(new Date()),1),11*60).toISOString(),
        deliveryWindowStartAt: localDateTime(addLocalDays(localDateForInstant(new Date()),1),11*60).toISOString(),
        deliveryWindowEndAt: localDateTime(addLocalDays(localDateForInstant(new Date()),1),12*60).toISOString(),
      };
      const prepareAtMs = Math.ceil((Date.now() + 150_000) / 60_000) * 60_000;
      const prepMinutes =
        (Date.parse(window.deliveryWindowStartAt) - prepareAtMs) / 60_000 - 30;
      expect(prepMinutes).toBeGreaterThanOrEqual(0);
      expect(prepMinutes).toBeLessThanOrEqual(1440);
      await prisma.product.update({
        where: { id: product.id },
        data: { preparationMinutes: prepMinutes },
      });
      const requestBody = {
        items,
        address: "LOCAL SCHEDULED PRINT TEST",
        latitude: 37.9601,
        longitude: 58.3261,
        scheduledDeliveryAt: window.scheduledDeliveryAt,
        idempotencyKey: randomUUID(),
      };
      const order = offered.slots.length
        ? await call<OrderResponseDto>("/orders", customerToken, requestBody)
        : await (async () => {
          const seeded = await prisma.$transaction(async tx => {
            const saved = await tx.order.create({data:{
              customerId:customer.id,branchId:branch.id,branchName:branch.name,
              address:requestBody.address,latitude:requestBody.latitude,longitude:requestBody.longitude,
              subtotal:10,deliveryFee:0,total:10,
              deliveryWindowStartAt:new Date(window.deliveryWindowStartAt),
              deliveryWindowEndAt:new Date(window.deliveryWindowEndAt),
              preparationStartsAt:new Date(prepareAtMs),
              items:{create:{productId:product.id,productName:product.name,unitPrice:10,quantity:1,lineTotal:10,preparationMinutes:prepMinutes,receiptPrinterIp:privateIp,receiptPrinterPort:endpoint.port,receiptPrinterTransport:"RAW_TCP"}},
            }});
            await app!.get(OrdersService).enqueueReceipt(tx,saved.id,`ORDER_CREATED:${saved.id}`);
            return saved;
          });
          return call<OrderResponseDto>(`/orders/${seeded.id}`,customerToken);
        })();
      fixtureIds.order = order.id;
      // Shared suite fixtures must never send the real worker to another LAN address.
      await prisma.receiptPrintTask.updateMany({where:{orderId:{not:order.id},status:{in:["PENDING","PROCESSING"]}},data:{status:"CANCELLED"}});
      expect(order.isPreparationPending).toBe(true);
      expect(Date.parse(order.preparationStartsAt!)).toBe(prepareAtMs);
      const tasks = await prisma.receiptPrintTask.findMany({
        where: { orderId: order.id },
      });
      expect(tasks).toHaveLength(2);
      expect(
        tasks.reduce((count, task) => {
          const plan = task.plan as unknown as ReceiptPrintPlanResponseDto;
          return count + (plan.mainJob ? 1 : 0) + plan.jobs.length;
        }, 0),
      ).toBe(3);
      expect(
        tasks.every(
          (task) =>
            task.status === "PENDING" &&
            task.nextAttemptAt.getTime() <= Date.now(),
        ),
      ).toBe(true);
      await save("fixture.json", {
        apiBase,
        order,
        session: {
          accessToken: adminToken,
          refreshToken: "unused-local-qa",
          expiresInSeconds: 172800,
          accessExpiresAt: Date.now() + 172800000,
          user: {
            id: admin.id,
            phone: admin.phone,
            role: admin.role,
            firstName: admin.firstName,
            lastName: null,
          },
        },
      });
      await save("progress.json", {
        phase: "planned",
        number: order.number,
        preparationStartsAt: order.preparationStartsAt,
        deliveryWindowStartAt: order.deliveryWindowStartAt,
        deliveryWindowEndAt: order.deliveryWindowEndAt,
      });
      const agentLog = createWriteStream(resolve(folder, "agent-console.log"), {
        mode: 0o600,
      });
      streams.push(agentLog);
      agent = spawn(
        process.env.SCHEDULED_LIVE_AGENT_BIN!,
        [
          "-api-url",
          `${apiBase}/api/v1`,
          "-listen",
          process.env.SCHEDULED_LIVE_AGENT_LISTEN ?? "127.0.0.1:17894",
          "-dispatch-dir",
          resolve(folder, "dispatch"),
          "-log-dir",
          resolve(folder, "agent-logs"),
        ],
        {
          env: {
            ...process.env,
            A7_TAGAM_RECEIPT_AGENT_TOKEN: agentToken,
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      agent.stdout?.pipe(agentLog);
      agent.stderr?.pipe(agentLog);
      const browserLog = createWriteStream(resolve(folder, "browser.log"), {
        mode: 0o600,
      });
      streams.push(browserLog);
      browser = spawn(
        resolve("../admin/node_modules/.bin/playwright"),
        [
          "test",
          "--config",
          resolve("../admin/playwright.integration.config.ts"),
          "scheduled-print-real-api.spec.ts",
        ],
        {
          cwd: resolve("../admin"),
          env: {
            ...process.env,
            SCHEDULED_PRINT_QA_FIXTURE: resolve(folder, "fixture.json"),
            SCHEDULED_LIVE_QA_DIR: folder,
          },
          stdio: ["ignore", "pipe", "pipe"],
        },
      );
      browser.stdout?.pipe(browserLog);
      browser.stderr?.pipe(browserLog);
      const deadline = Date.now() + 90_000;
      let delivered = 0;
      while (Date.now() < deadline) {
        delivered = await prisma.receiptPrintTask.count({
          where: { orderId: order.id, status: "DELIVERED" },
        });
        if (delivered === 2 && browser.exitCode === 0) break;
        if (browser.exitCode !== null && browser.exitCode !== 0)
          throw new Error(
            "Real admin browser proof failed; inspect browser.log",
          );
        await pause(1000);
      }
      expect(delivered).toBe(2);
      expect(browser.exitCode).toBe(0);
      expect(received).toHaveLength(3);
      expect(
        received.every(
          (item) =>
            Date.parse(item.at) < prepareAtMs &&
            item.bytes > 500 &&
            item.raster &&
            item.cut,
        ),
      ).toBe(true);
      const after = await call<OrderResponseDto>(
        `/orders/${order.id}`,
        adminToken,
      );
      expect(after.isPreparationPending).toBe(true);
      const completed = await prisma.receiptPrintTask.findMany({
        where: { orderId: order.id },
        orderBy: { sequence: "asc" },
      });
      await save("report.json", {
        passed: true,
        realClock: true,
        bookingSetup: offered.slots.length ? "HTTP_CREATE_SAME_DAY" : "SAVED_FUTURE_BOOKING_AFTER_HOURS",
        physicalPrinter: false,
        database: "alofood_test",
        orderNumber: order.number,
        scheduledDeliveryAt: order.scheduledDeliveryAt,
        preparationStartsAt: order.preparationStartsAt,
        firstBytesAt: received[0].at,
        printLatencyMs:
          Date.parse(received[0].at) - Date.parse(order.createdAt),
        stillPlanned: true,
        receipts: completed.map((task) => ({
          status: task.status,
          attempts: task.attempts,
          deliveredAt: task.deliveredAt,
        })),
        printerConnections: received,
      });
      await save("progress.json", {
        phase: "passed",
        number: order.number,
        receiptsDelivered: delivered,
      });
    }, 420_000);
  },
);
