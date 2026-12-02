import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/src/shared/auth";
import type { CourierStats } from "../model/types";

export function useCourierStats(fromDate: string, toDate: string, enabled = true) {
  const { session, authorizedRequest } = useSession();
  const search = new URLSearchParams({ fromDate, toDate }).toString();
  return useQuery({
    queryKey: ["courier-stats", session?.user.id ?? "anonymous", search],
    queryFn: ({ signal }) =>
      authorizedRequest<CourierStats>(`/tracking/courier-stats?${search}`, { signal }),
    enabled: Boolean(session) && enabled,
    staleTime: 30_000,
  });
}
