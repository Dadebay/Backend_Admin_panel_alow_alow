import type { components } from "@alowalow/api-contract";

/** New servers accept one instant; installed older servers keep the pair. */
export function deliverySelection(slot: components["schemas"]["DeliverySlotResponseDto"]) {
  return slot.scheduledDeliveryAt
    ? { scheduledDeliveryAt: slot.scheduledDeliveryAt }
    : { deliveryWindowStartAt: slot.deliveryWindowStartAt, deliveryWindowEndAt: slot.deliveryWindowEndAt };
}

export function deliveryTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ashgabat", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(value));
}

