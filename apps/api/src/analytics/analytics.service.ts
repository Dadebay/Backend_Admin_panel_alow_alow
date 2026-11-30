import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { AuthUser } from "../common/auth.types";
import {
  AnalyticsEventType as Event,
  Prisma,
  Role,
} from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import {
  AnalyticsBatchDto,
  AnalyticsEventDto,
  AnalyticsEventsQueryDto,
} from "./analytics.dto";
import { analyticsRange } from "./analytics-period";

const productEvents = new Set<Event>([
  Event.PRODUCT_TAP,
  Event.PRODUCT_VIEW,
  Event.CART_ADD,
  Event.CART_REMOVE,
  Event.FAVORITE_ADD,
  Event.FAVORITE_REMOVE,
]);

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async ingest(actor: AuthUser | null, dto: AnalyticsBatchDto) {
    const receivedAt = new Date();
    return this.prisma.$transaction(async (tx) => {
      // First write wins, including guest -> login retries. Never reattribute history.
      const existing = await tx.analyticsEvent.findMany({
        where: {
          installationId: dto.installationId,
          eventId: { in: dto.events.map((e) => e.eventId) },
        },
        select: { eventId: true },
      });
      const known = new Set(existing.map((e) => e.eventId));
      const events = dto.events.filter((e) => !known.has(e.eventId));
      for (const e of events) this.validateEvent(e, receivedAt);
      const ids = (
        key: "productId" | "categoryId" | "cafeId" | "bannerId" | "variantId",
      ) => [...new Set(events.flatMap((e) => (e[key] ? [e[key]] : [])))];
      const [products, categories, cafes, variants, banners] =
        await Promise.all([
          tx.product.findMany({
            where: { id: { in: ids("productId") } },
            select: {
              id: true,
              name: true,
              category: {
                select: {
                  id: true,
                  name: true,
                  cafe: { select: { id: true, name: true } },
                },
              },
            },
          }),
          tx.category.findMany({
            where: { id: { in: ids("categoryId") } },
            select: {
              id: true,
              name: true,
              cafe: { select: { id: true, name: true } },
            },
          }),
          tx.cafe.findMany({
            where: { id: { in: ids("cafeId") } },
            select: { id: true, name: true },
          }),
          tx.productVariant.findMany({
            where: { id: { in: ids("variantId") } },
            select: { id: true, name: true, productId: true },
          }),
          tx.banner.findMany({
            where: { id: { in: ids("bannerId") } },
            select: { id: true },
          }),
        ]);
      const rows: Prisma.AnalyticsEventCreateManyInput[] = events.map((e) => {
        const product = products.find((p) => p.id === e.productId);
        const category =
          product?.category ?? categories.find((c) => c.id === e.categoryId);
        const cafe = category?.cafe ?? cafes.find((c) => c.id === e.cafeId);
        const variant = variants.find((v) => v.id === e.variantId);
        if (
          (e.productId && !product) ||
          (e.categoryId && (!category || category.id !== e.categoryId)) ||
          (e.cafeId && (!cafe || cafe.id !== e.cafeId)) ||
          (e.variantId && (!variant || variant.productId !== e.productId)) ||
          (e.bannerId && !banners.some((b) => b.id === e.bannerId))
        ) {
          throw new BadRequestException("ANALYTICS_INVALID_REFERENCE");
        }
        return {
          ...e,
          occurredAt: new Date(e.occurredAt),
          receivedAt,
          searchQuery: e.searchQuery
            ?.trim()
            .replace(/\s+/g, " ")
            .toLocaleLowerCase(),
          installationId: dto.installationId,
          schemaVersion: dto.schemaVersion,
          platform: dto.platform,
          appVersion: dto.appVersion,
          locale: dto.locale,
          userId: actor?.id ?? null,
          actorRole: actor?.role ?? null,
          productName: product?.name,
          categoryId: category?.id,
          categoryName: category?.name,
          cafeId: cafe?.id,
          cafeName: cafe?.name,
          variantName: variant?.name,
        };
      });
      const result = rows.length
        ? await tx.analyticsEvent.createMany({
            data: rows,
            skipDuplicates: true,
          })
        : { count: 0 };
      return {
        acceptedEventIds: dto.events.map((e) => e.eventId),
        inserted: result.count,
        duplicates: dto.events.length - result.count,
      };
    });
  }

  private validateEvent(e: AnalyticsEventDto, now: Date) {
    const at = new Date(e.occurredAt).getTime();
    if (
      !/(Z|[+-]\d{2}:\d{2})$/i.test(e.occurredAt) ||
      !Number.isFinite(at) ||
      at < now.getTime() - 30 * 86400000 ||
      at > now.getTime() + 300000
    ) {
      throw new BadRequestException("ANALYTICS_INVALID_TIME");
    }
    const required = (condition: boolean, field: unknown) => {
      if (condition && (field === undefined || field === null || field === ""))
        throw new BadRequestException("ANALYTICS_MISSING_EVENT_FIELD");
    };
    required(productEvents.has(e.type), e.productId);
    required(e.type === Event.CATEGORY_VIEW, e.categoryId);
    required(e.type === Event.CAFE_VIEW, e.cafeId);
    required(e.type === Event.BANNER_TAP, e.bannerId);
    required(e.type === Event.SCREEN_VIEW, e.screen);
    required(e.type === Event.SEARCH, e.searchQuery?.trim());
    required(
      e.type === Event.CART_ADD || e.type === Event.CART_REMOVE,
      e.quantity,
    );
    required(e.type === Event.CHECKOUT_ERROR, e.errorCode);
    if (
      (e.variantId && !e.productId) ||
      (e.searchQuery != null && e.type !== Event.SEARCH) ||
      (e.resultCount != null && e.type !== Event.SEARCH) ||
      (e.errorCode != null && e.type !== Event.CHECKOUT_ERROR)
    ) {
      throw new BadRequestException("ANALYTICS_INVALID_EVENT_FIELD");
    }
  }

  authorize(actor: AuthUser) {
    if (actor.role !== Role.SUPER_ADMIN)
      throw new ForbiddenException(
        "Only the owner can read customer analytics",
      );
  }

  async events(actor: AuthUser, query: AnalyticsEventsQueryDto) {
    this.authorize(actor);
    const range = analyticsRange(query);
    const cursor = query.cursor
      ? await this.prisma.analyticsEvent.findUnique({
          where: { id: query.cursor },
          select: { id: true },
        })
      : null;
    if (query.cursor && !cursor)
      throw new BadRequestException("ANALYTICS_INVALID_CURSOR");
    const items = await this.prisma.analyticsEvent.findMany({
      where: {
        occurredAt: { gte: range.start, lt: range.end },
        userId: query.userId,
        installationId: query.installationId,
        productId: query.productId,
        type: query.type,
      },
      orderBy: [{ receivedAt: "asc" }, { id: "asc" }],
      ...(cursor ? { cursor: { id: cursor.id }, skip: 1 } : {}),
      take: query.limit + 1,
    });
    const hasMore = items.length > query.limit;
    const page = items.slice(0, query.limit);
    return { items: page, nextCursor: hasMore ? page.at(-1)!.id : null };
  }
}
