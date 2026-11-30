import { useQuery } from "@tanstack/react-query";
import type { components } from "@alowalow/api-contract";
import { useSession } from "@/src/shared/auth";
import { receiptQueueKey } from "./use-receipt-printing";

type Task = components["schemas"]["ReceiptTaskResponseDto"];
export type OrderPrintStatus = Pick<
  Task,
  "status" | "attempts" | "lastError" | "deliveredAt" | "documentType"
>;

const interval = () => (document.visibilityState === "visible" ? 10_000 : false);

/**
 * Read-only: shows the newest print task of one order without becoming a
 * print worker. All order cards share a single cached history request.
 */
export function useOrderPrintStatus(orderId: string): {
  status: OrderPrintStatus | null;
  isError: boolean;
} {
  const { authorizedRequest, session } = useSession();
  const role = session?.user.role;
  const allowed =
    role === "OPERATOR" || role === "ADMIN" || role === "SUPER_ADMIN";
  const history = useQuery({
    queryKey: [...receiptQueueKey, "order-status", session?.user.id],
    queryFn: ({ signal }) =>
      authorizedRequest<
        components["schemas"]["ReceiptQueueHistoryResponseDto"]
      >("/receipt-print-tasks/history", { signal }),
    enabled: Boolean(session) && allowed,
    staleTime: 5_000,
    retry: false,
    refetchInterval: interval,
    refetchIntervalInBackground: false,
  });
  // History is newest first, so the first match is the latest task.
  const task = history.data?.items.find((item) => item.orderId === orderId);
  return { status: task ?? null, isError: history.isError };
}
