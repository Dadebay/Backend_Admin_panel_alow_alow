import { BadRequestException, Injectable } from "@nestjs/common";
import { OrderStatus, Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  addLocalDays,
  localDateForInstant,
  localDateTime,
  timeToMinutes,
} from "./accounting-period";
import type {
  DrinkSalesQueryDto,
  DrinkSalesResponseDto,
} from "./drink-sales.dto";

const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;

@Injectable()
export class DrinkSalesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Basis matches `/accounting/sales`: orders are placed in the interval by
   * `createdAt` (Asia/Ashgabat) and every status except CANCELLED counts.
   * Only items whose product category has `isDrink = true` are summed.
   */
  async report(query: DrinkSalesQueryDto): Promise<DrinkSalesResponseDto> {
    const today = localDateForInstant(new Date());
    const toDate = query.toDate ?? query.fromDate ?? today;
    const fromDate = query.fromDate ?? toDate;
    const fromTime = query.fromTime ?? "00:00";
    const toTime = query.toTime ?? "24:00";
    let start: Date;
    let end: Date;
    try {
      start = localDateTime(fromDate, timeToMinutes(fromTime));
      end =
        query.toTime === undefined
          ? localDateTime(addLocalDays(toDate, 1), 0)
          : localDateTime(toDate, timeToMinutes(toTime));
    } catch {
      throw new BadRequestException("Invalid drink sales range");
    }
    if (
      end <= start ||
      end.getTime() - start.getTime() > MAX_RANGE_DAYS * DAY_MS
    ) {
      throw new BadRequestException(
        "Invalid drink sales range; maximum 366 days",
      );
    }

    const items = await this.prisma.orderItem.findMany({
      where: {
        order: {
          createdAt: { gte: start, lt: end },
          status: { not: OrderStatus.CANCELLED },
          ...(query.branchId ? { branchId: query.branchId } : {}),
        },
        product: { category: { isDrink: true } },
      },
      select: {
        orderId: true,
        productId: true,
        quantity: true,
        lineTotal: true,
        order: { select: { createdAt: true } },
        product: {
          select: { name: true, category: { select: { name: true } } },
        },
      },
    });

    const zero = () => new Prisma.Decimal(0);
    const products = new Map<
      string,
      {
        name: string;
        categoryName: string;
        quantity: number;
        amount: Prisma.Decimal;
      }
    >();
    const days = new Map<
      string,
      { quantity: number; amount: Prisma.Decimal }
    >();
    const orders = new Set<string>();
    let quantity = 0;
    let amount = zero();
    for (
      let day = localDateForInstant(start);
      day <= localDateForInstant(new Date(end.getTime() - 1));
      day = addLocalDays(day, 1)
    ) {
      days.set(day, { quantity: 0, amount: zero() });
    }
    for (const item of items) {
      orders.add(item.orderId);
      quantity += item.quantity;
      amount = amount.plus(item.lineTotal);
      const product = products.get(item.productId) ?? {
        name: item.product.name,
        categoryName: item.product.category.name,
        quantity: 0,
        amount: zero(),
      };
      product.quantity += item.quantity;
      product.amount = product.amount.plus(item.lineTotal);
      products.set(item.productId, product);
      const day = days.get(localDateForInstant(item.order.createdAt));
      if (day) {
        day.quantity += item.quantity;
        day.amount = day.amount.plus(item.lineTotal);
      }
    }

    return {
      fromDate,
      toDate,
      fromTime,
      toTime,
      branchId: query.branchId ?? null,
      totals: { quantity, amount: amount.toNumber(), orders: orders.size },
      products: [...products.entries()]
        .map(([productId, row]) => ({
          productId,
          name: row.name,
          categoryName: row.categoryName,
          quantity: row.quantity,
          amount: row.amount.toNumber(),
        }))
        .sort(
          (left, right) =>
            right.quantity - left.quantity ||
            right.amount - left.amount ||
            left.name.localeCompare(right.name),
        ),
      days: [...days.entries()].map(([date, row]) => ({
        date,
        quantity: row.quantity,
        amount: row.amount.toNumber(),
      })),
    };
  }
}
