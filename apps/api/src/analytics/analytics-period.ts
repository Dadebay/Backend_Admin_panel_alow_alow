import { BadRequestException } from "@nestjs/common";
import {
  addLocalDays,
  localDateForInstant,
  localDateRange,
} from "../accounting/accounting-period";
import type { AnalyticsRangeDto } from "./analytics.dto";

export function analyticsRange(query: AnalyticsRangeDto) {
  try {
    const to = query.toDate ?? localDateForInstant(new Date());
    const from = query.fromDate ?? addLocalDays(to, -29);
    const range = localDateRange(from, to);
    const days = (range.end.getTime() - range.start.getTime()) / 86400000;
    if (days <= 0 || days > 1096) throw new Error("range");
    return range;
  } catch {
    throw new BadRequestException("ANALYTICS_INVALID_DATE_RANGE");
  }
}
