import { Injectable } from "@nestjs/common";
import type { AuthUser } from "../common/auth.types";
import { Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  AnalyticsPageDto,
  AnalyticsProductsDto,
  AnalyticsRangeDto,
} from "./analytics.dto";
import { analyticsRange } from "./analytics-period";
import { AnalyticsService } from "./analytics.service";
import type {
  AnalyticsOverviewResponseDto,
  AnalyticsProductResponseDto,
  AnalyticsLocationResponseDto,
} from "./analytics-response.dto";

@Injectable()
export class AnalyticsReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  // PostgreSQL distinct tuples, FILTER, timezone buckets and FULL JOIN keep
  // multi-year aggregation in the database. Prisma groupBy cannot express them.
  // All user values are bound parameters; no event/order rows are loaded to JS.
  async overview(
    actor: AuthUser,
    query: AnalyticsRangeDto,
  ): Promise<AnalyticsOverviewResponseDto> {
    this.analytics.authorize(actor);
    const { start, end } = analyticsRange(query);
    return this.prisma.$transaction(
      async (tx) => {
        const eventWhere = Prisma.sql`"occurredAt" >= ${start} AND "occurredAt" < ${end} AND ("actorRole" IS NULL OR "actorRole" = 'CUSTOMER')`;
        const orderWhere = Prisma.sql`"createdAt" >= ${start} AND "createdAt" < ${end} AND source = ${query.source}::"OrderSource"`;
        const [engagement] = await tx.$queryRaw<
          AnalyticsOverviewResponseDto["engagement"][]
        >`
        SELECT count(*)::int AS events,
          count(DISTINCT "installationId")::int AS installations,
          count(DISTINCT "userId")::int AS "signedInUsers",
          count(DISTINCT ("installationId", "sessionId"))::int AS sessions,
          min("occurredAt") AS "firstEventAt"
        FROM "AnalyticsEvent" WHERE ${eventWhere}`;
        const [orders] = await tx.$queryRaw<
          AnalyticsOverviewResponseDto["orders"][]
        >`
        SELECT count(*)::int AS created,
          count(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled,
          count(*) FILTER (WHERE status <> 'CANCELLED')::int AS accepted,
          count(DISTINCT "customerId") FILTER (WHERE status <> 'CANCELLED')::int AS customers,
          coalesce(sum(subtotal - discount) FILTER (WHERE status <> 'CANCELLED'), 0)::float8 AS "orderedFoodAmount",
          coalesce(sum("deliveryFee") FILTER (WHERE status <> 'CANCELLED'), 0)::float8 AS "orderedDeliveryAmount"
        FROM "Order" WHERE ${orderWhere}`;
        const eventTypes = await tx.$queryRaw<
          AnalyticsOverviewResponseDto["eventTypes"]
        >`
        SELECT type::text AS type, count(*)::int AS count,
          count(DISTINCT ("installationId", "sessionId"))::int AS sessions
        FROM "AnalyticsEvent" WHERE ${eventWhere} GROUP BY type ORDER BY count DESC, type`;
        const daily = await tx.$queryRaw<AnalyticsOverviewResponseDto["daily"]>`
        WITH e AS (
          SELECT ("occurredAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ashgabat')::date AS day,
            count(*)::int AS events, count(DISTINCT "installationId")::int AS installations
          FROM "AnalyticsEvent" WHERE ${eventWhere} GROUP BY 1
        ), o AS (
          SELECT ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ashgabat')::date AS day,
            count(*) FILTER (WHERE status <> 'CANCELLED')::int AS orders,
            count(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled
          FROM "Order" WHERE ${orderWhere} GROUP BY 1
        ) SELECT to_char(day, 'YYYY-MM-DD') AS date, coalesce(events, 0)::int AS events,
          coalesce(installations, 0)::int AS installations, coalesce(orders, 0)::int AS orders,
          coalesce(cancelled, 0)::int AS cancelled
        FROM e FULL JOIN o USING (day) ORDER BY day`;
        const orderHours = await tx.$queryRaw<
          AnalyticsOverviewResponseDto["orderHours"]
        >`
        SELECT extract(isodow FROM local_time)::int AS weekday,
          extract(hour FROM local_time)::int AS hour, count(*)::int AS orders
        FROM (SELECT "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ashgabat' AS local_time
          FROM "Order" WHERE ${orderWhere} AND status <> 'CANCELLED') o
        GROUP BY 1, 2 ORDER BY 1, 2`;
        const searches = await tx.$queryRaw<
          AnalyticsOverviewResponseDto["searches"]
        >`
        SELECT "searchQuery" AS query, count(*)::int AS count
        FROM "AnalyticsEvent" WHERE ${eventWhere} AND type = 'SEARCH'
        GROUP BY "searchQuery" ORDER BY count DESC, "searchQuery" LIMIT 25`;
        const screens = await tx.$queryRaw<
          AnalyticsOverviewResponseDto["screens"]
        >`
        SELECT screen, count(*)::int AS views FROM "AnalyticsEvent"
        WHERE ${eventWhere} AND type = 'SCREEN_VIEW' GROUP BY screen ORDER BY views DESC, screen LIMIT 50`;
        const appVersions = await tx.$queryRaw<
          AnalyticsOverviewResponseDto["appVersions"]
        >`
        SELECT platform::text AS platform, "appVersion", locale,
          count(DISTINCT "installationId")::int AS installations, count(*)::int AS events
        FROM "AnalyticsEvent" WHERE ${eventWhere} GROUP BY platform, "appVersion", locale
        ORDER BY events DESC, platform, "appVersion", locale LIMIT 100`;
        return {
          periodStart: start.toISOString(),
          periodEnd: end.toISOString(),
          timeZone: "Asia/Ashgabat",
          source: query.source,
          engagement: engagement!,
          orders: orders!,
          eventTypes,
          daily,
          orderHours,
          searches,
          screens,
          appVersions,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 30000,
      },
    );
  }

  async products(actor: AuthUser, query: AnalyticsProductsDto) {
    this.analytics.authorize(actor);
    const { start, end } = analyticsRange(query);
    const sort = {
      taps: Prisma.sql`taps`,
      views: Prisma.sql`views`,
      orders: Prisma.sql`orders`,
      quantity: Prisma.sql`quantity`,
    }[query.sort];
    const rows = await this.prisma.$queryRaw<AnalyticsProductResponseDto[]>`
      WITH e AS (
        SELECT "productId", (array_agg("productName" ORDER BY "occurredAt" DESC, id DESC))[1] AS name,
          count(*) FILTER (WHERE type = 'PRODUCT_TAP')::int AS taps,
          count(*) FILTER (WHERE type = 'PRODUCT_VIEW')::int AS views,
          count(*) FILTER (WHERE type = 'CART_ADD')::int AS "cartAdds",
          count(*) FILTER (WHERE type = 'FAVORITE_ADD')::int AS "favoriteAdds"
        FROM "AnalyticsEvent" WHERE "occurredAt" >= ${start} AND "occurredAt" < ${end}
          AND ("actorRole" IS NULL OR "actorRole" = 'CUSTOMER') AND "productId" IS NOT NULL
        GROUP BY "productId"
      ), o AS (
        SELECT i."productId", (array_agg(i."productName" ORDER BY o."createdAt" DESC, o.id DESC))[1] AS name,
          count(DISTINCT o.id)::int AS orders, sum(i.quantity)::int AS quantity,
          sum(i."lineTotal")::float8 AS "orderedLineAmount"
        FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
        WHERE o."createdAt" >= ${start} AND o."createdAt" < ${end}
          AND o.status <> 'CANCELLED' AND o.source = ${query.source}::"OrderSource"
        GROUP BY i."productId"
      ) SELECT coalesce(e."productId", o."productId") AS "productId", coalesce(e.name, o.name) AS name,
        coalesce(taps, 0)::int AS taps, coalesce(views, 0)::int AS views,
        coalesce("cartAdds", 0)::int AS "cartAdds", coalesce("favoriteAdds", 0)::int AS "favoriteAdds",
        coalesce(orders, 0)::int AS orders, coalesce(quantity, 0)::int AS quantity,
        coalesce("orderedLineAmount", 0)::float8 AS "orderedLineAmount"
      FROM e FULL JOIN o USING ("productId") ORDER BY ${sort} DESC, "productId"
      LIMIT ${query.limit + 1} OFFSET ${(query.page - 1) * query.limit}`;
    return {
      items: rows.slice(0, query.limit),
      page: query.page,
      hasMore: rows.length > query.limit,
    };
  }

  async locations(actor: AuthUser, query: AnalyticsPageDto) {
    this.analytics.authorize(actor);
    const { start, end } = analyticsRange(query);
    const rows = await this.prisma.$queryRaw<AnalyticsLocationResponseDto[]>`
      SELECT "deliveryWelayatName" AS welayat, "deliveryEtrapName" AS district,
        -- Latest order address inside the cell: a readable label for the ~1km point.
        (array_agg(address ORDER BY "createdAt" DESC, id DESC))[1] AS address,
        -- Fixed 0.01 degree cells (~1km); negative coordinates use floor too.
        (floor(latitude * 100) / 100 + 0.005)::float8 AS "latitudeCenter",
        (floor(longitude * 100) / 100 + 0.005)::float8 AS "longitudeCenter",
        count(*)::int AS orders, count(DISTINCT "customerId")::int AS customers,
        sum(subtotal - discount)::float8 AS "orderedFoodAmount",
        sum("deliveryFee")::float8 AS "orderedDeliveryAmount"
      FROM "Order" WHERE "createdAt" >= ${start} AND "createdAt" < ${end}
        AND status <> 'CANCELLED' AND source = ${query.source}::"OrderSource"
      GROUP BY 1, 2, 4, 5 ORDER BY orders DESC, welayat NULLS LAST, district NULLS LAST,
        "latitudeCenter" NULLS LAST, "longitudeCenter" NULLS LAST
      LIMIT ${query.limit + 1} OFFSET ${(query.page - 1) * query.limit}`;
    return {
      items: rows.slice(0, query.limit),
      page: query.page,
      hasMore: rows.length > query.limit,
      gridDegrees: 0.01,
    };
  }
}
