import { BadRequestException, Injectable } from "@nestjs/common";
import { OrderStatus } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  localDateForInstant,
  localDateRange,
} from "../accounting/accounting-period";
import type {
  CourierStatsQueryDto,
  CourierStatsResponseDto,
} from "./courier-stats.dto";

const MAX_RANGE_DAYS = 3650;
const DONE = [
  OrderStatus.DELIVERED,
  OrderStatus.CASH_RETURNED,
  OrderStatus.RECONCILED,
];

@Injectable()
export class CourierStatsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Orders count when the courier delivered them (`deliveredAt`, Asia/Ashgabat days).
   * "Earnings" are the delivery fees of those orders: the system keeps no
   * separate courier payout, so this is the delivery income the courier handled.
   */
  async report(query: CourierStatsQueryDto): Promise<CourierStatsResponseDto> {
    const today = localDateForInstant(new Date());
    const toDate = query.toDate ?? query.fromDate ?? today;
    const fromDate = query.fromDate ?? toDate;
    let range: { start: Date; end: Date };
    try {
      range = localDateRange(fromDate, toDate);
    } catch {
      throw new BadRequestException("Invalid courier stats range");
    }
    if (
      range.end <= range.start ||
      range.end.getTime() - range.start.getTime() > MAX_RANGE_DAYS * 86_400_000
    )
      throw new BadRequestException(
        "Invalid courier stats range; maximum 3650 days",
      );

    const groups = await this.prisma.order.groupBy({
      by: ["courierId"],
      where: {
        courierId: { not: null },
        status: { in: DONE },
        deliveredAt: { gte: range.start, lt: range.end },
      },
      _count: { _all: true },
      _sum: { deliveryFee: true, total: true },
    });
    const ids = groups.flatMap((group) =>
      group.courierId ? [group.courierId] : [],
    );
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true, phone: true },
    });
    const byId = new Map(users.map((user) => [user.id, user]));
    const couriers = groups
      .flatMap((group) => {
        const user = group.courierId ? byId.get(group.courierId) : undefined;
        if (!group.courierId || !user) return [];
        const delivery = Number(group._sum.deliveryFee ?? 0);
        return [
          {
            courierId: group.courierId,
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone,
            orders: group._count._all,
            deliveryAmount: Math.round(delivery * 100) / 100,
            foodAmount:
              Math.round((Number(group._sum.total ?? 0) - delivery) * 100) /
              100,
          },
        ];
      })
      .sort(
        (a, b) =>
          b.orders - a.orders ||
          b.deliveryAmount - a.deliveryAmount ||
          a.phone.localeCompare(b.phone),
      );
    return {
      fromDate,
      toDate,
      couriers,
      totalOrders: couriers.reduce((sum, row) => sum + row.orders, 0),
      totalDeliveryAmount:
        Math.round(
          couriers.reduce((sum, row) => sum + row.deliveryAmount, 0) * 100,
        ) / 100,
    };
  }
}
