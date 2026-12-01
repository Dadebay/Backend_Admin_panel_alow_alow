import { describe, expect, it } from "vitest";
import {
  deliverySlots,
  resolveDeliveryWindow,
  preparationIsPending,
  assertPreparationStarted,
  assertDeliveryWindowStarted,
} from "../src/orders/delivery-schedule";

const hours = { enabled: true, opensAt: "10:30", closesAt: "23:00" };
const morning = new Date("2026-11-29T04:00:00Z"); // 09:00 Ashgabat
describe("same-day delivery times", () => {
  it("offers separate hourly times with compatible legacy fields and preparation lead time", () => {
    const slots = deliverySlots(morning, 20, hours);
    expect(slots[0]).toEqual({
      scheduledDeliveryAt: new Date("2026-11-29T06:00:00Z"),
      deliveryWindowStartAt: new Date("2026-11-29T06:00:00Z"),
      deliveryWindowEndAt: new Date("2026-11-29T07:00:00Z"),
      preparationStartsAt: new Date("2026-11-29T05:10:00Z"),
    });
    expect(slots.at(-1)?.deliveryWindowEndAt).toEqual(
      new Date("2026-11-29T18:00:00Z"),
    );
    expect(
      slots.every(
        (slot) =>
          slot.deliveryWindowEndAt.getTime() -
            slot.deliveryWindowStartAt.getTime() ===
          3_600_000,
      ),
    ).toBe(true);
  });
  it("normalizes an exact time and legacy window to the same persisted schedule", () => {
    const exact = { scheduledDeliveryAt: "2026-11-29T18:00:00+05:00" };
    const legacy = {
      deliveryWindowStartAt: "2026-11-29T13:00:00Z",
      deliveryWindowEndAt: "2026-11-29T14:00:00Z",
    };
    expect(resolveDeliveryWindow(exact, morning, 20, hours)).toEqual(
      resolveDeliveryWindow(legacy, morning, 20, hours),
    );
    expect(() =>
      resolveDeliveryWindow({ ...exact, ...legacy }, morning, 20, hours),
    ).toThrow("one delivery time representation");
    for (const scheduledDeliveryAt of [
      "2026-11-29T03:00:00Z",
      "2026-11-30T13:00:00Z",
      "2026-11-29T13:15:00Z",
    ]) {
      expect(() =>
        resolveDeliveryWindow({ scheduledDeliveryAt }, morning, 20, hours),
      ).toThrow("no longer available");
    }
    expect(() =>
      resolveDeliveryWindow(exact, new Date("2026-11-29T12:10:00Z"), 20, hours),
    ).toThrow("no longer available");
  });
  it("removes a window exactly when its preparation deadline is reached", () => {
    const deadline = new Date("2026-11-29T05:10:00Z");
    expect(
      deliverySlots(deadline, 20, hours)[0]?.deliveryWindowStartAt,
    ).toEqual(new Date("2026-11-29T07:00:00Z"));
  });
  it("returns no windows near closing and never rolls over into tomorrow", () => {
    expect(deliverySlots(new Date("2026-11-29T17:10:00Z"), 0, hours)).toEqual(
      [],
    );
    expect(deliverySlots(new Date("2026-11-29T18:31:00Z"), 0, null)).toEqual(
      [],
    );
  });
  it("handles overnight hours and closed gaps within an hour", () => {
    const night = deliverySlots(new Date("2026-11-28T19:00:00Z"), 0, {
      enabled: true,
      opensAt: "20:00",
      closesAt: "02:00",
    });
    expect(
      night.map((slot) => slot.deliveryWindowStartAt.toISOString()),
    ).toEqual([
      "2026-11-28T20:00:00.000Z",
      "2026-11-29T15:00:00.000Z",
      "2026-11-29T16:00:00.000Z",
      "2026-11-29T17:00:00.000Z",
      "2026-11-29T18:00:00.000Z",
    ]);
    const gap = deliverySlots(morning, 0, {
      enabled: true,
      opensAt: "10:45",
      closesAt: "10:30",
    });
    expect(
      gap.some(
        (slot) =>
          slot.deliveryWindowStartAt.toISOString() ===
          "2026-11-29T05:00:00.000Z",
      ),
    ).toBe(false);
  });
  it("keeps omission backward compatible but rejects unpaired, past, other-day and unoffered times", () => {
    expect(resolveDeliveryWindow({}, morning, 20, hours)).toBeNull();
    expect(() =>
      resolveDeliveryWindow(
        { deliveryWindowStartAt: "2026-11-29T13:00:00Z" },
        morning,
        20,
        hours,
      ),
    ).toThrow("Both delivery window times");
    for (const [start, end] of [
      ["2026-11-29T03:00:00Z", "2026-11-29T04:00:00Z"],
      ["2026-11-30T13:00:00Z", "2026-11-30T14:00:00Z"],
      ["2026-11-29T13:15:00Z", "2026-11-29T14:15:00Z"],
    ]) {
      expect(() =>
        resolveDeliveryWindow(
          { deliveryWindowStartAt: start, deliveryWindowEndAt: end },
          morning,
          20,
          hours,
        ),
      ).toThrow("no longer available");
    }
  });
  it("accepts equivalent explicit offsets and enforces preparation and delivery boundaries independently", () => {
    const window = resolveDeliveryWindow(
      {
        deliveryWindowStartAt: "2026-11-29T18:00:00+05:00",
        deliveryWindowEndAt: "2026-11-29T19:00:00+05:00",
      },
      morning,
      20,
      hours,
    )!;
    const order = { ...window, status: "COOKING" };
    expect(preparationIsPending(order, morning)).toBe(true);
    expect(() => assertPreparationStarted(order, morning)).toThrow(
      "not started",
    );
    expect(() =>
      assertPreparationStarted(order, window.preparationStartsAt),
    ).not.toThrow();
    expect(() =>
      assertDeliveryWindowStarted(order, window.preparationStartsAt),
    ).toThrow("not started");
    expect(() =>
      assertDeliveryWindowStarted(order, window.deliveryWindowStartAt),
    ).not.toThrow();
  });
});
