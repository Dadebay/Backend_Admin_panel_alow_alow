import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import type { AppEnv } from "../src/config/env";
import { CategoryReceiptMode, ReceiptPrinterTransport, Role } from "../src/generated/prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import { ReceiptAgentGuard } from "../src/orders/receipt-agent.guard";
import { buildReceiptPrintPlan } from "../src/orders/receipt-print-plan";
import type { ReceiptAgentOutcomeDto } from "../src/orders/receipt-queue.dto";
import type { OrderResponseDto, ReceiptPrintPlanResponseDto } from "../src/orders/orders-response.dto";

describe("standalone agent item delivery results", () => {
  let app: INestApplication, prisma: PrismaService, server: Parameters<typeof request>[0];
  let customerId: string, adminToken: string;
  const products: { id: string; name: string }[] = [];
  const station = randomUUID();
  const token = "receipt-item-test-agent-token-at-least-32-characters";
  beforeAll(async () => {
    const config = { get: () => token } as unknown as ConfigService<AppEnv, true>;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ReceiptAgentGuard).useValue(new ReceiptAgentGuard(config)).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, "127.0.0.1");
    server = app.getHttpServer() as Parameters<typeof request>[0];
    prisma = app.get(PrismaService);
    const customer = await prisma.user.create({ data: { phone: "+99365008891" } });
    const admin = await prisma.user.create({ data: { phone: "+99365008892", role: Role.SUPER_ADMIN } });
    customerId = customer.id;
    adminToken = await app.get(JwtService).signAsync({ sub: admin.id, phone: admin.phone, role: admin.role });
    const category = await prisma.category.create({ data: { name: "Receipt evidence fixture", slug: randomUUID() } });
    for (let index=0; index<10; index++) {
      products.push(await prisma.product.create({ data: { categoryId: category.id, name: `Receipt item ${index}`, slug: randomUUID(), description: "Local fixture", price: 10 } }));
    }
  });
  afterAll(async () => { await app?.close(); });
  const fixture = async (mode?: "SEPARATE_WITH_NONE" | "NONE") => {
    const groups = [`category:${randomUUID()}`, `category:${randomUUID()}`];
    const order = await prisma.order.create({
      data: {
        customerId, subtotal: 100, total: 100, deliveryFee: 0,
        address: "Local receipt evidence fixture", latitude: 37.9, longitude: 58.3,
        items: { create: products.map((p,index) => ({
          productId: p.id, productName: p.name, quantity: 1, unitPrice: 10, lineTotal: 10,
          receiptMode: mode === "NONE" || (mode === "SEPARATE_WITH_NONE" && index >= 6)
            ? CategoryReceiptMode.NONE : mode ? CategoryReceiptMode.SEPARATE : CategoryReceiptMode.GROUPED,
          receiptGroupKey: mode === "SEPARATE_WITH_NONE" && index < 6 ? groups[index < 3 ? 0 : 1] : null,
          receiptPrinterIp: mode === "NONE" || (mode === "SEPARATE_WITH_NONE" && index >= 6)
            ? null : mode ? "192.168.10.11" : index < 5 ? "192.168.10.11" : "192.168.10.12",
          receiptPrinterPort: 9100, receiptPrinterTransport: ReceiptPrinterTransport.RAW_TCP,
        })) },
      },
      include: { items: true, gifts: true },
    });
    const plan = buildReceiptPrintPlan(order, { printerIp: "192.168.10.10", printerPort: 9100, transport: ReceiptPrinterTransport.RAW_TCP });
    const task = await prisma.receiptPrintTask.create({ data: { orderId: order.id, eventKey: randomUUID(), documentType: "ORDER", status: "PROCESSING", stationId: station, claimedBy: station, claimToken: randomUUID(), attempts: 1, plan } });
    return { order, task, plan };
  };
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const payload = (f: Fixture, outcome: ReceiptAgentOutcomeDto["outcome"]="DELIVERED", statuses?: ReceiptAgentOutcomeDto["copies"]): ReceiptAgentOutcomeDto => {
    const copies = statuses ?? [
      { index: 0, copyType: "MAIN" as const, printerIp: "192.168.10.10", printerPort: 9100, status: "SENT" as const },
      ...f.plan.jobs.map((job,index) => ({ index:index+1, copyType:"KITCHEN" as const, printerIp:job.printerIp, printerPort:job.printerPort, status:"SENT" as const, ...(job.groupKey ? {groupKey:job.groupKey} : {}) })),
    ];
    return {
      claimToken: f.task.claimToken!, outcome, reportedAt: "2026-12-01T17:05:12Z", copies,
      items: f.order.items.map(item => ({
        itemId: item.id, printed: true,
        copies: copies.filter(copy => copy.copyType==="MAIN" || f.plan.jobs[copy.index-1]?.items.some(line => line.id===item.id)).map(copy => ({ copyIndex:copy.index, copyType:copy.copyType, status:copy.status, ...("groupKey" in copy ? {groupKey:copy.groupKey} : {}) })),
      })),
    };
  };
  const post = (f: Fixture, body: unknown, stationId=station) => request(server).post(`/api/v1/receipt-agent/tasks/${f.task.id}/outcome`).set("Authorization", `Bearer ${token}`).set("X-Receipt-Agent-Id",stationId).send(body);
  const read = async (f: Fixture) => {
    const response = await request(server).get(`/api/v1/orders/${f.order.id}`).set("Authorization", `Bearer ${adminToken}`).expect(200);
    return response.body as OrderResponseDto;
  };
  it("accepts the new strict HTTP payload for ten items/two kitchens and replays idempotently", async () => {
    const f = await fixture(), body = payload(f);
    expect(f.plan.jobs).toHaveLength(2);
    await post(f,body).expect(201);
    const first = await read(f);
    expect(first.items).toHaveLength(10);
    for (const item of first.items) expect(item.receiptPrint).toEqual({ printed: true, printedAt: "2026-12-01T17:05:12.000Z", copies: [{ copyType: "MAIN", status: "SENT" }, { copyType: "KITCHEN", status: "SENT" }] });
    await post(f,{ ...body, reportedAt: "2026-12-01T17:06:00Z" }).expect(201);
    expect((await read(f)).items.map(item=>item.receiptPrint)).toEqual(first.items.map(item=>item.receiptPrint));
    expect(await prisma.auditLog.count({ where: { entityId:f.task.id, action:"receipt.delivery_result" } })).toBe(1);
    const plan = (await prisma.receiptPrintTask.findUniqueOrThrow({ where: { id:f.task.id } })).plan as unknown as ReceiptPrintPlanResponseDto;
    expect(plan).toEqual(f.plan);
  });
  it("accepts groupKey on both copy report levels without combining separate jobs on one printer", async () => {
    const f = await fixture("SEPARATE_WITH_NONE"), body = payload(f);
    expect(f.plan.jobs).toHaveLength(2);
    expect(new Set(f.plan.jobs.map(job => job.printerIp)).size).toBe(1);
    expect(new Set(f.plan.jobs.map(job => job.groupKey)).size).toBe(2);
    expect(body.copies!.filter(copy => "groupKey" in copy)).toHaveLength(2);
    await post(f,body).expect(201);
    const order = await read(f);
    const kitchenItems = new Set(f.plan.jobs.flatMap(job => job.items.map(item => item.id)));
    for (const item of order.items) {
      expect(item.receiptPrint?.printed).toBe(true);
      expect(item.receiptPrint?.copies).toEqual(kitchenItems.has(item.id)
        ? [{copyType:"MAIN",status:"SENT"},{copyType:"KITCHEN",status:"SENT"}]
        : [{copyType:"MAIN",status:"SENT"}]);
    }
    expect((await prisma.receiptPrintTask.findUniqueOrThrow({where:{id:f.task.id}})).plan).toEqual(f.plan);
  });
  it("keeps all NONE products on the main receipt without inventing kitchen copies", async () => {
    const f = await fixture("NONE"), body = payload(f);
    expect(f.plan.jobs).toHaveLength(0);
    expect(f.plan.mainJob?.items).toHaveLength(10);
    expect(body.copies).toHaveLength(1);
    await post(f,body).expect(201);
    for (const item of (await read(f)).items) expect(item.receiptPrint?.copies).toEqual([{copyType:"MAIN",status:"SENT"}]);
  });
  it("saves partial RETRY/UNCERTAIN reports and keeps SENT through the next lease", async () => {
    const f = await fixture(), body = payload(f, "RETRY");
    body.copies![1]!.status = "FAILED";
    body.copies![2]!.status = "UNCERTAIN";
    const partial = payload(f,"RETRY",body.copies);
    await post(f,partial).expect(201);
    await post(f,partial).expect(201);
    const before = await read(f);
    expect(before.items.every(item=>item.receiptPrint?.printed)).toBe(true);
    expect(before.items.filter(item=>item.receiptPrint?.copies.some(copy=>copy.status==="FAILED"))).toHaveLength(5);
    expect(before.items.filter(item=>item.receiptPrint?.copies.some(copy=>copy.status==="UNCERTAIN"))).toHaveLength(5);
    f.task = await prisma.receiptPrintTask.update({ where: { id:f.task.id }, data: { status:"PROCESSING", attempts:2, claimToken:randomUUID() } });
    const retry = payload(f);
    retry.copies![0]!.status = "NOT_ATTEMPTED";
    await post(f,payload(f,"DELIVERED",retry.copies)).expect(201);
    expect((await read(f)).items.every(item=>item.receiptPrint?.copies.every(copy=>copy.status==="SENT"))).toBe(true);
    await post(f,partial).expect(409); // Replaced lease cannot write stale evidence.
  });
  it("does not trust printed=true, foreign item IDs or unrelated plan copy indices", async () => {
    const f=await fixture(), foreign=await fixture();
    const body=payload(f,"UNCERTAIN");
    body.items=[
      { itemId: f.order.items[0]!.id, printed:true, copies:[{copyIndex:0,copyType:"MAIN",status:"UNCERTAIN"}] },
      { itemId: f.order.items[1]!.id, printed:true, copies:[{copyIndex:0,copyType:"KITCHEN",status:"SENT"}] },
      { itemId: foreign.order.items[0]!.id, printed:true, copies:[{copyIndex:0,copyType:"MAIN",status:"SENT"}] },
      { itemId: randomUUID(), printed:true, copies:[{copyIndex:0,copyType:"MAIN",status:"SENT"}] },
    ];
    await post(f,body).expect(201);
    const items=await read(f);
    expect(items.items.find(item=>item.id===f.order.items[0]!.id)?.receiptPrint).toMatchObject({printed:false,printedAt:null});
    expect(items.items.find(item=>item.id===f.order.items[1]!.id)?.receiptPrint).toBeNull();
    expect((await read(foreign)).items.every(item=>item.receiptPrint===null)).toBe(true);
  });
  it("accepts old agents without inventing ticks and ignores cancellation receipt evidence", async () => {
    const old=await fixture();
    await post(old,{claimToken:old.task.claimToken,outcome:"DELIVERED"}).expect(201);
    expect((await read(old)).items.every(item=>item.receiptPrint===null)).toBe(true);
    const f=await fixture();
    await post(f,payload(f)).expect(201);
    const before=(await read(f)).items.map(item=>item.receiptPrint);
    f.task=await prisma.receiptPrintTask.create({data:{ orderId:f.order.id,eventKey:randomUUID(),documentType:"CANCELLATION",status:"PROCESSING",attempts:1,stationId:station,claimedBy:station,claimToken:randomUUID(),plan:f.plan }});
    await post(f,payload(f,"FAILED")).expect(201);
    expect((await read(f)).items.map(item=>item.receiptPrint)).toEqual(before);
  });
  it("validates nested fields and limits and denies foreign or unauthenticated workers", async () => {
    const f=await fixture(), body=payload(f);
    for (const bad of [
      {...body,reportedAt:"bad-date"},
      {...body,copies:[{...body.copies![0],status:"PRINTED"}]},
      {...body,copies:[{...body.copies![0],groupKey:"x".repeat(81)}]},
      {...body,items:[{...body.items![0],copies:[{...body.items![0]!.copies[0],groupKey:42}]}]},
      {...body,items:[{...body.items![0],extra:true}]},
      {...body,items:Array.from({length:201},()=>body.items![0])},
    ]) await post(f,bad).expect(400);
    await post(f,body,randomUUID()).expect(409);
    await request(server).post(`/api/v1/receipt-agent/tasks/${f.task.id}/outcome`).set("X-Receipt-Agent-Id",station).send(body).expect(401);
    expect((await read(f)).items.every(item=>item.receiptPrint===null)).toBe(true);
  });
});
