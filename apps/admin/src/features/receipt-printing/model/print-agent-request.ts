import type { components } from "@alowalow/api-contract";

type ReceiptPrintPlan = components["schemas"]["ReceiptPrintPlanResponseDto"];

export function buildPrintAgentRequest(
  plan: ReceiptPrintPlan,
  supportsDetails: boolean,
  dispatchId: string,
) {
  // `groupKey` (separate-category receipts) is not part of the local agent's
  // strict /print schema, which rejects unknown fields; strip it.
  const jobs = [...(plan.mainJob ? [plan.mainJob] : []), ...plan.jobs].map(
    (job) => {
      const copy: Partial<typeof job> = { ...job };
      delete copy.groupKey;
      return copy as Omit<typeof job, "groupKey">;
    },
  );
  return {
    dispatchId,
    orderId: plan.orderId,
    orderNumber: plan.orderNumber,
    documentType: plan.documentType,
    cancellationReason: plan.cancellationReason,
    summary: plan.summary,
    ...(supportsDetails ? { metadata: plan.metadata ?? null } : {}),
    jobs: supportsDetails
      ? jobs.map((job, index) => ({
          ...job,
          copyType: plan.mainJob && index === 0 ? "MAIN" : "KITCHEN",
        }))
      : jobs,
    unassignedItems: plan.unassignedItems,
  };
}
