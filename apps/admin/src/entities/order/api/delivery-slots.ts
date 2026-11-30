import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { components } from "@alowalow/api-contract";
import { useSession } from "@/src/shared/auth";
import { orderQueryKeys } from "./order-queries";

type SlotRequest = components["schemas"]["DeliverySlotsRequestDto"];
type Slots = components["schemas"]["DeliverySlotsResponseDto"];
type QuoteRequest = components["schemas"]["QuoteOrderDto"];
type Quote = components["schemas"]["OrderQuoteResponseDto"];

export function useDeliverySlots(items: SlotRequest["items"], enabled = true) {
  const { session, authorizedRequest } = useSession();
  const [clock, setClock] = useState<{ responseTime: number; serverTime: number } | null>(null);
  const query = useQuery({
    queryKey: orderQueryKeys.deliverySlots(session?.user.id ?? "anonymous", items),
    queryFn: async ({ signal }) => {
      const data = await authorizedRequest<Slots>("/orders/delivery-slots", { method: "POST", body: JSON.stringify({ items }), signal });
      return { ...data, receivedAt: performance.now() };
    },
    enabled: Boolean(session && enabled && items.length),
    staleTime: 15_000, gcTime: 60_000, retry: 1,
    refetchInterval: () => document.visibilityState === "visible" ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
  const serverNow = query.data && clock?.responseTime === query.data.receivedAt ? clock.serverTime : query.data ? Date.parse(query.data.serverTime) : Infinity;
  const slots = query.data?.slots.filter((slot) => Date.parse(slot.preparationStartsAt) > serverNow) ?? [];
  useEffect(() => {
    const data = query.data;
    if (!enabled || !data) return;
    let timer: number;
    const tick = () => {
      const now = Date.parse(data.serverTime) + Math.max(0, performance.now() - data.receivedAt);
      setClock({ responseTime: data.receivedAt, serverTime: now });
      const next = data.slots.find((slot) => Date.parse(slot.preparationStartsAt) > now);
      if (next) timer = window.setTimeout(tick, Math.max(1, Date.parse(next.preparationStartsAt) - now + 1));
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [enabled, query.data, query.dataUpdatedAt]);
  return { ...query, slots };
}

export function useScheduledOrderQuote(body: QuoteRequest, enabled: boolean) {
  const { session, authorizedRequest } = useSession();
  return useQuery({
    queryKey: orderQueryKeys.quote(session?.user.id ?? "anonymous", body),
    queryFn: ({ signal }) => authorizedRequest<Quote>("/orders/quote", { method: "POST", body: JSON.stringify(body), signal }),
    enabled: Boolean(session && enabled), staleTime: 15_000, gcTime: 60_000, retry: false,
  });
}
