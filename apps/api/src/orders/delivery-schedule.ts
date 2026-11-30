import { BadRequestException, ConflictException } from "@nestjs/common";
import { localDateForInstant, localDateTime, timeToMinutes } from "../accounting/accounting-period";

export const DELIVERY_SLOT_MINUTES = 60;
export const DELIVERY_DISPATCH_BUFFER_MINUTES = 30;
const MINUTE_MS = 60_000;

export type DeliveryWindow = {
  deliveryWindowStartAt: Date;
  deliveryWindowEndAt: Date;
  preparationStartsAt: Date;
};
export type DeliveryHours = { enabled: boolean; opensAt: string; closesAt: string };

export function deliverySlots(
  now: Date,
  preparationMinutes: number,
  hours: DeliveryHours | null,
): (DeliveryWindow & { scheduledDeliveryAt: Date })[] {
  const day = localDateForInstant(now);
  const lead = (Math.max(0, preparationMinutes) + DELIVERY_DISPATCH_BUFFER_MINUTES) * MINUTE_MS;
  const slots: (DeliveryWindow & { scheduledDeliveryAt: Date })[] = [];
  for (let minute = 0; minute + DELIVERY_SLOT_MINUTES <= 1440; minute += DELIVERY_SLOT_MINUTES) {
    const start = localDateTime(day, minute);
    const end = localDateTime(day, minute + DELIVERY_SLOT_MINUTES);
    const preparationStartsAt = new Date(start.getTime() - lead);
    if (preparationStartsAt.getTime() <= now.getTime()) continue;
    if (hours?.enabled) {
      const opens = timeToMinutes(hours.opensAt);
      const closes = timeToMinutes(hours.closesAt);
      const fits = opens === closes || (opens < closes
        ? minute >= opens && minute + DELIVERY_SLOT_MINUTES <= closes
        : minute >= opens || minute + DELIVERY_SLOT_MINUTES <= closes);
      if (!fits) continue;
    }
    // Keep the old pair for installed clients; the selected delivery instant
    // is the start, not a promise of a one-hour delivery interval.
    slots.push({ scheduledDeliveryAt: start, deliveryWindowStartAt: start, deliveryWindowEndAt: end, preparationStartsAt });
  }
  return slots;
}

export function resolveDeliveryWindow(
  input: { scheduledDeliveryAt?: string | null; deliveryWindowStartAt?: string | null; deliveryWindowEndAt?: string | null },
  now: Date,
  preparationMinutes: number,
  hours: DeliveryHours | null,
): DeliveryWindow | null {
  const exact = input.scheduledDeliveryAt;
  if (exact && (input.deliveryWindowStartAt || input.deliveryWindowEndAt)) {
    throw new BadRequestException("Choose one delivery time representation");
  }
  if (!exact && !input.deliveryWindowStartAt && !input.deliveryWindowEndAt) return null;
  if (!exact && (!input.deliveryWindowStartAt || !input.deliveryWindowEndAt)) {
    throw new BadRequestException("Both delivery window times are required");
  }
  const start = new Date(exact ?? input.deliveryWindowStartAt!).getTime();
  const end = exact ? null : new Date(input.deliveryWindowEndAt!).getTime();
  const match = deliverySlots(now, preparationMinutes, hours).find(
    (slot) => slot.scheduledDeliveryAt.getTime() === start && (end === null || slot.deliveryWindowEndAt.getTime() === end),
  );
  if (!match) throw new ConflictException("The delivery window is no longer available; choose another time today");
  // Existing nullable columns already persist the exact instant. Retaining
  // their shape avoids a second persisted clock and a destructive migration.
  return { deliveryWindowStartAt: match.deliveryWindowStartAt, deliveryWindowEndAt: match.deliveryWindowEndAt, preparationStartsAt: match.preparationStartsAt };
}

export function preparationIsPending(
  order: { status: string; preparationStartsAt?: Date | null },
  now = new Date(),
) {
  return order.status === "COOKING" && Boolean(order.preparationStartsAt && order.preparationStartsAt > now);
}

export function assertPreparationStarted(order: { preparationStartsAt?: Date | null }, now = new Date()) {
  if (order.preparationStartsAt && order.preparationStartsAt > now) {
    throw new ConflictException("Scheduled order preparation has not started yet");
  }
}

export function assertDeliveryWindowStarted(order: { deliveryWindowStartAt?: Date | null }, now = new Date()) {
  if (order.deliveryWindowStartAt && order.deliveryWindowStartAt > now) {
    throw new ConflictException("The scheduled delivery window has not started yet");
  }
}
