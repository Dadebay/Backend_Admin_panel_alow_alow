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
): DeliveryWindow[] {
  const day = localDateForInstant(now);
  const lead = (Math.max(0, preparationMinutes) + DELIVERY_DISPATCH_BUFFER_MINUTES) * MINUTE_MS;
  const slots: DeliveryWindow[] = [];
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
    slots.push({ deliveryWindowStartAt: start, deliveryWindowEndAt: end, preparationStartsAt });
  }
  return slots;
}

export function resolveDeliveryWindow(
  input: { deliveryWindowStartAt?: string | null; deliveryWindowEndAt?: string | null },
  now: Date,
  preparationMinutes: number,
  hours: DeliveryHours | null,
): DeliveryWindow | null {
  if (!input.deliveryWindowStartAt && !input.deliveryWindowEndAt) return null;
  if (!input.deliveryWindowStartAt || !input.deliveryWindowEndAt) {
    throw new BadRequestException("Both delivery window times are required");
  }
  const start = new Date(input.deliveryWindowStartAt).getTime();
  const end = new Date(input.deliveryWindowEndAt).getTime();
  const match = deliverySlots(now, preparationMinutes, hours).find(
    (slot) => slot.deliveryWindowStartAt.getTime() === start && slot.deliveryWindowEndAt.getTime() === end,
  );
  if (!match) throw new ConflictException("The delivery window is no longer available; choose another time today");
  return match;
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
