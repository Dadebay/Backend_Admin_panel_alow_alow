import { useQuery } from "@tanstack/react-query";
import type { components } from "@alowalow/api-contract";
import { useSession } from "@/src/shared/auth";
import { ApiError } from "@/src/shared/api/api-client";

export type AppUsersSnapshot = components["schemas"]["AppUsersResponseDto"];

export function useAppUsers(fromDate?: string) {
  const { session, authorizedRequest } = useSession();
  return useQuery({
    queryKey: ["analytics", session?.user.id, "users", fromDate ?? null] as const,
    queryFn: ({ signal }) =>
      authorizedRequest<AppUsersSnapshot>(
        fromDate ? `/analytics/users?fromDate=${fromDate}` : "/analytics/users",
        { signal },
      ),
    enabled: session?.user.role === "SUPER_ADMIN",
    staleTime: 15_000,
    gcTime: 300_000,
    refetchInterval: () =>
      document.visibilityState === "visible" ? 30_000 : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: (count, error) =>
      !(error instanceof ApiError && error.status < 500) && count < 1,
  });
}
