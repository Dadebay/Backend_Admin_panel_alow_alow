import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/src/shared/auth";
import {
  drinkSalesSearch,
  type DrinkSalesQuery,
} from "../model/drink-sales-search";
import type { DrinkSalesReport } from "../model/types";

export const drinkSalesQueryKeys = {
  all: ["drink-sales"] as const,
  report: (userId: string, search: string) =>
    [...drinkSalesQueryKeys.all, userId, search] as const,
};

export function useDrinkSales(query: DrinkSalesQuery, enabled = true) {
  const { session, authorizedRequest } = useSession();
  const search = drinkSalesSearch(query);
  return useQuery({
    queryKey: drinkSalesQueryKeys.report(session?.user.id ?? "anonymous", search),
    queryFn: ({ signal }) =>
      authorizedRequest<DrinkSalesReport>(`/accounting/drink-sales?${search}`, {
        signal,
      }),
    enabled: Boolean(session) && enabled,
    staleTime: 30_000,
  });
}
