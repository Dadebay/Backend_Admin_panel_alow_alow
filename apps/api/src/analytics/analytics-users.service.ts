import { BadRequestException, Injectable } from "@nestjs/common";
import type { AuthUser } from "../common/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { AnalyticsService } from "./analytics.service";
import type {
  AppUserPlatformDto,
  AppUsersQueryDto,
  AppUsersResponseDto,
} from "./analytics-users.dto";
import {
  localDateForInstant,
  localDateTime,
} from "../accounting/accounting-period";

export function appUserPeriods(now: Date) {
  const date = new Date(now.getTime() + 5 * 3_600_000)
    .toISOString()
    .slice(0, 10);
  const today = new Date(`${date}T00:00:00+05:00`);
  return {
    today,
    last7Days: new Date(today.getTime() - 6 * 86_400_000),
    last30Days: new Date(today.getTime() - 29 * 86_400_000),
  };
}

@Injectable()
export class AnalyticsUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  async snapshot(
    actor: AuthUser,
    query: AppUsersQueryDto = {},
  ): Promise<AppUsersResponseDto> {
    this.analytics.authorize(actor);
    const now = new Date();
    let periodStart: Date | null = null;
    if (query.fromDate) {
      try {
        periodStart = localDateTime(query.fromDate, 0);
      } catch {
        throw new BadRequestException("Invalid fromDate");
      }
      if (query.fromDate > localDateForInstant(now))
        throw new BadRequestException("fromDate cannot be in the future");
    }
    const period = appUserPeriods(now);
    // Cross-source distinct-person aggregation belongs in PostgreSQL. Indexed
    // lateral lookups read one latest mobile event/device per eligible account;
    // the report never loads customer/event histories into the API process.
    const rows = await this.prisma.$queryRaw<AppUserPlatformDto[]>`
      WITH verified AS (
        SELECT DISTINCT ON ("userId") "userId", platform, "verifiedAt"
        FROM "LoginAttempt"
        WHERE status = 'VERIFIED' AND "userId" IS NOT NULL
          AND platform IS NOT NULL AND "verifiedAt" <= ${now}
        ORDER BY "userId", "verifiedAt" DESC, id DESC
      ), people AS (
        SELECT u."isActive",
          coalesce(device.platform, 'UNKNOWN') AS platform,
          greatest(
            CASE WHEN u."lastLoginAt" <= ${now} THEN u."lastLoginAt" END,
            e."occurredAt", p."lastSeenAt", l."verifiedAt"
          ) AS activity_at
        FROM "User" u
        LEFT JOIN LATERAL (
          SELECT platform, "occurredAt" FROM "AnalyticsEvent"
          WHERE "userId" = u.id AND "actorRole" = 'CUSTOMER'
            AND platform IN ('ANDROID', 'IOS') AND "occurredAt" <= ${now}
          ORDER BY "occurredAt" DESC, id DESC LIMIT 1
        ) e ON true
        LEFT JOIN LATERAL (
          SELECT platform, "lastSeenAt" FROM "PushDevice"
          WHERE "userId" = u.id AND "lastSeenAt" <= ${now}
          ORDER BY "lastSeenAt" DESC, id DESC LIMIT 1
        ) p ON true
        LEFT JOIN verified l ON l."userId" = u.id
        LEFT JOIN LATERAL (
          SELECT platform FROM (VALUES
            (e.platform::text, e."occurredAt", 1),
            (p.platform::text, p."lastSeenAt", 2),
            (l.platform::text, l."verifiedAt", 3)
          ) AS signals(platform, at, priority)
          WHERE platform IS NOT NULL
          ORDER BY at DESC, priority, platform LIMIT 1
        ) device ON true
        WHERE u.role = 'CUSTOMER' AND u."deletedAt" IS NULL
          AND u."lastLoginAt" IS NOT NULL
      )
      SELECT platform, count(*)::int AS registered,
        count(*) FILTER (WHERE "isActive" AND activity_at >= ${period.today})::int AS "activeToday",
        count(*) FILTER (WHERE "isActive" AND activity_at >= ${period.last7Days})::int AS "active7Days",
        count(*) FILTER (WHERE "isActive" AND activity_at >= ${period.last30Days})::int AS "active30Days",
        count(*) FILTER (WHERE "isActive" AND activity_at >= ${periodStart ?? now})::int AS "activeInPeriod"
      FROM people GROUP BY platform`;
    const platforms = (["ANDROID", "IOS", "UNKNOWN"] as const).map(
      (platform) =>
        rows.find((row) => row.platform === platform) ?? {
          platform,
          registered: 0,
          activeToday: 0,
          active7Days: 0,
          active30Days: 0,
          activeInPeriod: 0,
        },
    );
    const totals = platforms.reduce(
      (sum, row) => ({
        registered: sum.registered + row.registered,
        activeToday: sum.activeToday + row.activeToday,
        active7Days: sum.active7Days + row.active7Days,
        active30Days: sum.active30Days + row.active30Days,
        activeInPeriod: (sum.activeInPeriod ?? 0) + (row.activeInPeriod ?? 0),
      }),
      {
        registered: 0,
        activeToday: 0,
        active7Days: 0,
        active30Days: 0,
        activeInPeriod: 0,
      },
    );
    // Without fromDate the response keeps its original shape.
    const withPeriod = periodStart !== null;
    const strip = <T extends { activeInPeriod?: number }>(value: T): T => {
      if (withPeriod) return value;
      const { activeInPeriod, ...rest } = value;
      void activeInPeriod;
      return rest as T;
    };
    return {
      ...(periodStart ? { periodStart: periodStart.toISOString() } : {}),
      asOf: now.toISOString(),
      timeZone: "Asia/Ashgabat",
      todayStart: period.today.toISOString(),
      last7DaysStart: period.last7Days.toISOString(),
      last30DaysStart: period.last30Days.toISOString(),
      totals: strip(totals),
      platforms: platforms.map((platform) => strip(platform)),
    };
  }
}
