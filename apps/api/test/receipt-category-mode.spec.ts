import { describe, expect, it } from "vitest";
import {
  CategoryReceiptMode,
  OrderStatus,
  ReceiptPrinterTransport,
} from "../src/generated/prisma/client";
import { outstandingKitchenJobs } from "../src/orders/receipt-kitchen-history";
import {
  buildReceiptPrintPlan,
  kitchenJobKey,
  resolveReceiptRoute,
} from "../src/orders/receipt-print-plan";

const RAW = ReceiptPrinterTransport.RAW_TCP;
const route = (ip: string | null) => ({
  receiptPrinterIp: ip,
  receiptPrinterPort: ip ? 9100 : null,
  receiptPrinterTransport: ip ? RAW : null,
});
const MAIN = { printerIp: "192.168.0.1", printerPort: 9100, transport: RAW };
const HAN = "192.168.0.86";

function line(
  id: string,
  name: string,
  category: {
    id: string;
    mode: CategoryReceiptMode;
    ip: string | null;
  },
  dishIp: string | null = null,
) {
  return {
    id,
    productName: name,
    variantName: null,
    unitPrice: 10,
    quantity: 1,
    ...resolveReceiptRoute(dishIp ? route(dishIp) : null, {
      id: category.id,
      receiptMode: category.mode,
      route: category.ip ? route(category.ip) : null,
    }),
  };
}

function order(
  items: ReturnType<typeof line>[],
  status: OrderStatus = OrderStatus.COOKING,
) {
  return {
    id: "order-1",
    number: 7,
    status,
    cancellationReason: null,
    subtotal: 10 * items.length,
    discount: 0,
    deliveryFee: 0,
    total: 10 * items.length,
    deliveryEtrapName: null,
    items,
  };
}

const garnir = {
  id: "cat-garnir",
  mode: CategoryReceiptMode.SEPARATE,
  ip: HAN,
};
const pizza = { id: "cat-pizza", mode: CategoryReceiptMode.SEPARATE, ip: HAN };
const salat = { id: "cat-salat", mode: CategoryReceiptMode.GROUPED, ip: HAN };
const salat2 = { id: "cat-soup", mode: CategoryReceiptMode.GROUPED, ip: HAN };
const drinks = { id: "cat-drinks", mode: CategoryReceiptMode.NONE, ip: HAN };

describe("category receipt mode in the print plan", () => {
  it("GROUPED categories on one printer share a single kitchen receipt (unchanged behaviour)", () => {
    const plan = buildReceiptPrintPlan(
      order([line("a", "Салат", salat), line("b", "Суп", salat2)]),
      MAIN,
    );
    expect(plan.jobs).toHaveLength(1);
    expect(plan.jobs[0]?.items.map((i) => i.id)).toEqual(["a", "b"]);
    expect(plan.jobs[0]).not.toHaveProperty("groupKey");
  });

  it("legacy lines without a mode behave as grouped", () => {
    const plan = buildReceiptPrintPlan(
      order([
        {
          id: "a",
          productName: "Х",
          variantName: null,
          unitPrice: 1,
          quantity: 1,
          ...route(HAN),
        } as ReturnType<typeof line>,
      ]),
      MAIN,
    );
    expect(plan.jobs).toHaveLength(1);
    expect(plan.jobs[0]).not.toHaveProperty("groupKey");
  });

  it("SEPARATE categories get one receipt each on the same printer, GROUPED stay together", () => {
    const plan = buildReceiptPrintPlan(
      order([
        line("g1", "Рис", garnir),
        line("g2", "Картофель", garnir),
        line("p1", "Пицца", pizza),
        line("s1", "Салат", salat),
        line("s2", "Суп", salat2),
      ]),
      MAIN,
    );
    expect(plan.jobs).toHaveLength(3);
    expect(new Set(plan.jobs.map((j) => j.printerIp))).toEqual(new Set([HAN]));
    const byGroup = Object.fromEntries(
      plan.jobs.map((j) => [j.groupKey ?? "grouped", j.items.map((i) => i.id)]),
    );
    expect(byGroup).toEqual({
      "category:cat-garnir": ["g1", "g2"],
      "category:cat-pizza": ["p1"],
      grouped: ["s1", "s2"],
    });
    // The main receipt always lists everything.
    expect(plan.mainJob?.items).toHaveLength(5);
    expect(plan.unassignedItems).toEqual([]);
  });

  it("NONE categories print no kitchen receipt and are not reported as unrouted, but stay on the main receipt", () => {
    const plan = buildReceiptPrintPlan(
      order([line("d", "Кола", drinks), line("s", "Салат", salat)]),
      MAIN,
    );
    expect(plan.jobs).toHaveLength(1);
    expect(plan.jobs[0]?.items.map((i) => i.id)).toEqual(["s"]);
    expect(plan.unassignedItems).toEqual([]);
    expect(plan.mainJob?.items.map((i) => i.id)).toEqual(["d", "s"]);
    const onlyDrinks = buildReceiptPrintPlan(
      order([line("d", "Кола", drinks)]),
      MAIN,
    );
    expect(onlyDrinks.jobs).toEqual([]);
  });

  it("SEPARATE without a printer is reported as unassigned, not silently dropped", () => {
    const plan = buildReceiptPrintPlan(
      order([line("x", "Блюдо", { ...garnir, ip: null })]),
      MAIN,
    );
    expect(plan.jobs).toEqual([]);
    expect(plan.unassignedItems.map((i) => i.id)).toEqual(["x"]);
  });

  it("a dish-level printer override wins over the category printer and mode", () => {
    const OTHER = "192.168.0.87";
    const plan = buildReceiptPrintPlan(
      order([
        line("o1", "Особое 1", garnir, OTHER),
        line("o2", "Особое 2", drinks, OTHER),
        line("g", "Рис", garnir),
      ]),
      MAIN,
    );
    const other = plan.jobs.find((j) => j.printerIp === OTHER);
    expect(other?.items.map((i) => i.id)).toEqual(["o1", "o2"]);
    expect(other).not.toHaveProperty("groupKey");
    const han = plan.jobs.find((j) => j.printerIp === HAN);
    expect(han?.groupKey).toBe("category:cat-garnir");
    expect(han?.items.map((i) => i.id)).toEqual(["g"]);
  });

  it("jobs are ordered deterministically", () => {
    const items = [line("p", "Пицца", pizza), line("g", "Рис", garnir)];
    const a = buildReceiptPrintPlan(order(items), MAIN).jobs.map(kitchenJobKey);
    const b = buildReceiptPrintPlan(order([...items].reverse()), MAIN).jobs.map(
      kitchenJobKey,
    );
    expect(a).toEqual(b);
  });

  it("resolveReceiptRoute snapshots mode and group key", () => {
    expect(
      resolveReceiptRoute(null, {
        id: "c",
        receiptMode: CategoryReceiptMode.SEPARATE,
        route: route(HAN),
      }),
    ).toMatchObject({ receiptMode: "SEPARATE", receiptGroupKey: "category:c" });
    expect(
      resolveReceiptRoute(null, {
        id: "c",
        receiptMode: CategoryReceiptMode.NONE,
        route: route(HAN),
      }),
    ).toMatchObject({
      receiptMode: "NONE",
      receiptPrinterIp: null,
      receiptGroupKey: null,
    });
    expect(
      resolveReceiptRoute(route(HAN), {
        id: "c",
        receiptMode: CategoryReceiptMode.NONE,
        route: null,
      }),
    ).toMatchObject({ receiptMode: "GROUPED", receiptPrinterIp: HAN });
  });
});

describe("kitchen history with separate receipts", () => {
  const task = (
    sequence: number,
    eventKey: string,
    documentType: "ORDER" | "CANCELLATION",
    jobs: unknown[],
    status = "DELIVERED",
  ) => ({ sequence, eventKey, documentType, status, plan: { jobs } });
  const tx = (tasks: ReturnType<typeof task>[]) =>
    ({
      auditLog: { findMany: () => Promise.resolve([]) },
      receiptPrintTask: { findMany: () => Promise.resolve(tasks) },
    }) as never;
  const j = (groupKey: string | undefined, id: string, quantity = 1) => ({
    printerIp: HAN,
    printerPort: 9100,
    transport: RAW,
    ...(groupKey ? { groupKey } : {}),
    items: [{ id, name: id, quantity, unitPrice: 1 }],
  });

  it("keeps separate and grouped receipts of one printer apart", async () => {
    const jobs = await outstandingKitchenJobs(
      tx([
        task(1, "ORDER_CREATED:o", "ORDER", [
          j("category:g", "g1"),
          j(undefined, "s1"),
        ]),
      ]),
      "o",
    );
    expect(jobs.map((x) => [x.groupKey, x.items[0]?.id])).toEqual([
      ["category:g", "g1"],
      [undefined, "s1"],
    ]);
  });

  it("an edit cancellation only reduces the matching group", async () => {
    const jobs = await outstandingKitchenJobs(
      tx([
        task(1, "ORDER_CREATED:o", "ORDER", [
          j("category:g", "g1", 2),
          j(undefined, "s1", 1),
        ]),
        task(2, "ORDER_EDITED:o:VERSION:2:CANCELLATION", "CANCELLATION", [
          j("category:g", "g1", 1),
        ]),
      ]),
      "o",
    );
    expect(
      jobs.map((x) => [x.groupKey, x.items[0]?.id, x.items[0]?.quantity]),
    ).toEqual([
      ["category:g", "g1", 1],
      [undefined, "s1", 1],
    ]);
  });

  it("full cancellation deducts per group and the cancellation plan keeps separate receipts", async () => {
    const created = task(1, "ORDER_CREATED:o", "ORDER", [
      j("category:g", "g1"),
      j("category:p", "p1"),
    ]);
    const jobs = await outstandingKitchenJobs(tx([created]), "o", true);
    expect(jobs.map((x) => x.groupKey)).toEqual(["category:g", "category:p"]);
    const plan = buildReceiptPrintPlan(
      order([line("g1", "Рис", garnir)], OrderStatus.CANCELLED),
      MAIN,
    );
    expect(plan.documentType).toBe("CANCELLATION");
  });

  it("undelivered separate tasks are not counted as printed", async () => {
    const jobs = await outstandingKitchenJobs(
      tx([
        task(1, "ORDER_CREATED:o", "ORDER", [j("category:g", "g1")], "PENDING"),
      ]),
      "o",
    );
    expect(jobs).toEqual([]);
  });
});
