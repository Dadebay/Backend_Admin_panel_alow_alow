import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/src/shared/auth";
import { ApiError } from "@/src/shared/api/api-client";
import type { AnalyticsResponses } from "../model/types";

export const analyticsQueryKeys = {
  all: ["analytics"] as const,
  resource: (
    userId: string | undefined,
    resource: keyof AnalyticsResponses,
    search: string,
  ) => [...analyticsQueryKeys.all, userId, resource, search] as const,
};

export function useAnalytics<T extends keyof AnalyticsResponses>(
  resource: T,
  search: string,
  enabled = true,
) {
  const { session, authorizedRequest } = useSession();
  return useQuery({
    queryKey: analyticsQueryKeys.resource(session?.user.id, resource, search),
    queryFn: ({ signal }) =>
      authorizedRequest<AnalyticsResponses[T]>(
        `/analytics/${resource}?${search}`,
        { signal },
      ),
    enabled: enabled && session?.user.role === "SUPER_ADMIN",
    staleTime: 60_000,
    gcTime: 600_000,
    retry: (failures, error) =>
      !(
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500
      ) && failures < 1,
    refetchOnWindowFocus: false,
    refetchInterval: false,
  });
}
