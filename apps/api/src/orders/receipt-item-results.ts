import type { ReceiptAgentOutcomeDto } from "./receipt-queue.dto";

export const RECEIPT_COPY_TYPES = ["MAIN", "KITCHEN"] as const;
export const RECEIPT_COPY_STATUSES = [
  "SENT", "FAILED", "UNCERTAIN", "NOT_ATTEMPTED", "SKIPPED_ON_MAIN",
] as const;
type CopyType = (typeof RECEIPT_COPY_TYPES)[number];
type CopyStatus = (typeof RECEIPT_COPY_STATUSES)[number];
type StoredCopy = {
  copyType: CopyType;
  status: CopyStatus;
  reportedAt: string;
  sentAt: string | null;
};

function storedCopies(value: unknown): StoredCopy[] {
  if (!value || typeof value !== "object" || !("copies" in value) || !Array.isArray(value.copies)) return [];
  return value.copies.filter((copy: unknown): copy is StoredCopy => {
    if (!copy || typeof copy !== "object") return false;
    const row = copy as Partial<StoredCopy>;
    return RECEIPT_COPY_TYPES.includes(row.copyType!) && RECEIPT_COPY_STATUSES.includes(row.status!) &&
      typeof row.reportedAt === "string" && (row.sentAt === null || typeof row.sentAt === "string");
  });
}

/** Compact delivery evidence per item/copy type, never physical paper confirmation. */
export function mergeReceiptItemResults(
  current: unknown,
  copies: { copyType: CopyType; status: CopyStatus }[],
  reportedAt: string,
) {
  const merged = new Map(storedCopies(current).map(copy => [copy.copyType, copy]));
  for (const copy of copies) {
    const previous = merged.get(copy.copyType);
    // Journal replay and failed later attempts cannot revoke a confirmed send.
    if (previous?.status === "SENT") continue;
    merged.set(copy.copyType, {
      copyType: copy.copyType,
      status: copy.status,
      reportedAt,
      sentAt: copy.status === "SENT" ? reportedAt : null,
    });
  }
  return { copies: RECEIPT_COPY_TYPES.flatMap(type => merged.has(type) ? [merged.get(type)!] : []) };
}

export function receiptItemPrintView(value: unknown) {
  const copies = storedCopies(value);
  if (!copies.length) return null;
  const sentDates = copies.filter(copy => copy.status === "SENT" && copy.sentAt).map(copy => copy.sentAt!).sort();
  return {
    printed: sentDates.length > 0,
    printedAt: sentDates[0] ?? null,
    copies: copies.map(({ copyType, status }) => ({ copyType, status })),
  };
}

type PlanJob = { items: { id: string }[] };
type TaskPlan = { mainJob?: PlanJob | null; jobs?: PlanJob[] };

/** Bind evidence to this frozen plan; gift/foreign IDs and unrelated copies cannot mark an item. */
export function boundReceiptItemResults(planValue: unknown, dto: ReceiptAgentOutcomeDto) {
  const plan = planValue as TaskPlan;
  const jobs = [
    ...(plan.mainJob ? [{ job: plan.mainJob, type: "MAIN" as const }] : []),
    ...(plan.jobs ?? []).map(job => ({ job, type: "KITCHEN" as const })),
  ];
  return (dto.items ?? []).map(item => ({
    itemId: item.itemId,
    copies: item.copies.filter(copy => {
      const planned = jobs[copy.copyIndex];
      return planned?.type === copy.copyType && planned.job.items.some(line => line.id === item.itemId);
    }),
  })).filter(item => item.copies.length > 0);
}
