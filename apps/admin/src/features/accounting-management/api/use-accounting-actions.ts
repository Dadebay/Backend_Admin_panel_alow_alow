import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  accountingQueryKeys,
  type CashHandoff,
  type ConfirmCashHandoff,
  type SubmitCashHandoff,
} from "@/src/entities/accounting";
import { useSession } from "@/src/shared/auth";
import { ApiError } from "@/src/shared/api/api-client";

export function useAccountingActions() {
  const { authorizedRequest } = useSession();
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: accountingQueryKeys.all });
  const refreshConflict = (error: Error) => {
    if (error instanceof ApiError && error.status === 409) return refresh();
  };

  const submitHandoff = useMutation({
    mutationFn: (body: SubmitCashHandoff) =>
      authorizedRequest<CashHandoff>("/accounting/handoffs", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: refresh,
    onError: refreshConflict,
  });
  const confirmHandoff = useMutation({
    mutationFn: ({ id, body }: { id: string; body: ConfirmCashHandoff }) =>
      authorizedRequest<CashHandoff>(`/accounting/handoffs/${id}/confirm`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: refresh,
    onError: refreshConflict,
  });
  return { submitHandoff, confirmHandoff };
}
