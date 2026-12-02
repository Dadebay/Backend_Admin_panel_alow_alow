import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { Role } from "../src/generated/prisma/client";
import { PrismaService } from "../src/prisma/prisma.service";
import { appUserPeriods } from "../src/analytics/analytics-users.service";
import type { AppUsersResponseDto } from "../src/analytics/analytics-users.dto";

describe("app user statistics", () => {
  let app: INestApplication, prisma: PrismaService;
  let server: Parameters<typeof request>[0];
  const tokens = {} as Record<Role, string>;
  const root = "/api/v1/analytics/users";
  const day = 86_400_000;
  const ago = (days: number) => new Date(Date.now() - days * day);
  const auth = (role = Role.SUPER_ADMIN) => ({
    Authorization: `Bearer ${tokens[role]}`,
  });
  const snapshot = async () =>
    (await request(server).get(root).set(auth()).expect(200))
      .body as AppUsersResponseDto;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Parameters<typeof request>[0];
    for (const [i, role] of Object.values(Role).entries()) {
      const user = await prisma.user.create({
        data: { phone: `+9936505900${i}`, role },
      });
      tokens[role] = await app
        .get(JwtService)
        .signAsync({ sub: user.id, role, phone: user.phone });
    }
  });
  afterAll(async () => {
    await app.close();
  });

  it("uses inclusive Ashgabat calendar days across UTC midnight and month boundaries", () => {
    const at = appUserPeriods(new Date("2026-11-30T19:00:00Z"));
    expect(at.today.toISOString()).toBe("2026-11-30T19:00:00.000Z");
    expect(at.last7Days.toISOString()).toBe("2026-11-24T19:00:00.000Z");
    expect(at.last30Days.toISOString()).toBe("2026-11-01T19:00:00.000Z");
    expect(
      appUserPeriods(new Date("2026-11-30T18:59:59Z")).today.toISOString(),
    ).toBe("2026-11-29T19:00:00.000Z");
  });

  it("denies anonymous and every non-owner role", async () => {
    await request(server).get(root).expect(401);
    for (const role of Object.values(Role).filter(
      (r) => r !== Role.SUPER_ADMIN,
    )) {
      await request(server).get(root).set(auth(role)).expect(403);
    }
  });

  it("counts distinct registered people, last-known devices and each activity window without guessing unknown platforms", async () => {
    const before = await snapshot();
    const create = (index: number, extra: object = {}) =>
      prisma.user.create({
        data: {
          phone: `+993650591${String(index).padStart(2, "0")}`,
          lastLoginAt: ago(40),
          ...extra,
        },
      });
    const android = await create(1);
    const ios = await create(2);
    const olderAndroid = await create(3);
    await create(4); // A registered legacy account with no device metadata.
    await create(5, { lastLoginAt: new Date() }); // Today's login; platform still unknown.
    const disabled = await create(6, { isActive: false, lastLoginAt: ago(2) });
    const assisted = await create(7, { lastLoginAt: null });
    const deleted = await create(8, {
      lastLoginAt: new Date(),
      deletedAt: new Date(),
    });
    await create(9, { role: Role.ADMIN, lastLoginAt: new Date() });
    const push = (userId: string, platform: "ANDROID" | "IOS", days: number) =>
      prisma.pushDevice.create({
        data: {
          userId,
          platform,
          installationId: randomUUID(),
          lastSeenAt: ago(days),
        },
      });
    await push(android.id, "IOS", 3);
    await push(android.id, "IOS", 4);
    await push(olderAndroid.id, "ANDROID", 10);
    await push(disabled.id, "IOS", 2);
    await push(deleted.id, "ANDROID", 0);
    await prisma.loginAttempt.createMany({
      data: [
        {
          phone: ios.phone,
          userId: ios.id,
          platform: "IOS",
          status: "VERIFIED",
          verifiedAt: ago(2),
        },
        {
          phone: assisted.phone,
          userId: assisted.id,
          platform: "IOS",
          status: "FAILED",
          createdAt: new Date(),
        },
      ],
    });
    const event = (
      userId: string | null,
      platform: "ANDROID" | "IOS",
      occurredAt: Date,
    ) => ({
      userId,
      actorRole: userId ? Role.CUSTOMER : null,
      platform,
      occurredAt,
      eventId: randomUUID(),
      installationId: randomUUID(),
      sessionId: randomUUID(),
      type: "APP_OPEN" as const,
      appVersion: "2.0.2+22",
      locale: "tk",
    });
    await prisma.analyticsEvent.createMany({
      data: [
        event(android.id, "ANDROID", new Date()),
        event(android.id, "ANDROID", new Date()),
        event(ios.id, "ANDROID", new Date(Date.now() + 60_000)), // Future observation cannot claim activity yet.
        event(null, "ANDROID", new Date()), // Guests are not invented as people.
      ],
    });
    const after = await snapshot();
    expect(after.totals).toEqual({
      registered: before.totals.registered + 6,
      activeToday: before.totals.activeToday + 2,
      active7Days: before.totals.active7Days + 3,
      active30Days: before.totals.active30Days + 4,
    });
    const additions = {
      ANDROID: {
        registered: 2,
        activeToday: 1,
        active7Days: 1,
        active30Days: 2,
      },
      IOS: { registered: 2, activeToday: 0, active7Days: 1, active30Days: 1 },
      UNKNOWN: {
        registered: 2,
        activeToday: 1,
        active7Days: 1,
        active30Days: 1,
      },
    };
    for (const row of after.platforms) {
      const previous = before.platforms.find(
        (p) => p.platform === row.platform,
      )!;
      for (const key of [
        "registered",
        "activeToday",
        "active7Days",
        "active30Days",
      ] as const) {
        expect(row[key]).toBe(previous[key] + additions[row.platform][key]);
        expect(after.platforms.reduce((sum, p) => sum + p[key], 0)).toBe(
          after.totals[key],
        );
      }
    }
    expect(after.timeZone).toBe("Asia/Ashgabat");
    expect(Object.keys(after).sort()).toEqual([
      "asOf",
      "last30DaysStart",
      "last7DaysStart",
      "platforms",
      "timeZone",
      "todayStart",
      "totals",
    ]);
  });

  it("reflects an actual authenticated APP_OPEN batch once without counting installs as extra people", async () => {
    const user = await prisma.user.create({
      data: { phone: "+99365059120", lastLoginAt: ago(40) },
    });
    const token = await app
      .get(JwtService)
      .signAsync({ sub: user.id, role: user.role, phone: user.phone });
    const before = await snapshot();
    const batch = {
      schemaVersion: 1,
      installationId: randomUUID(),
      platform: "IOS",
      appVersion: "2.0.2+22",
      locale: "tk",
      events: [
        {
          eventId: randomUUID(),
          sessionId: randomUUID(),
          type: "APP_OPEN",
          occurredAt: new Date().toISOString(),
        },
      ],
    };
    for (let i = 0; i < 2; i++)
      await request(server)
        .post("/api/v1/analytics/events")
        .set({ Authorization: `Bearer ${token}` })
        .send(batch)
        .expect(200);
    const after = await snapshot();
    expect(after.totals.registered).toBe(before.totals.registered);
    expect(after.totals.activeToday).toBe(before.totals.activeToday + 1);
    expect(after.platforms.find((p) => p.platform === "IOS")!.registered).toBe(
      before.platforms.find((p) => p.platform === "IOS")!.registered + 1,
    );
    expect(
      after.platforms.find((p) => p.platform === "UNKNOWN")!.registered,
    ).toBe(
      before.platforms.find((p) => p.platform === "UNKNOWN")!.registered - 1,
    );
  });

  it("adds activeInPeriod only when fromDate is requested and rejects bad dates", async () => {
    const root = "/api/v1/analytics/users";
    const plain = await request(server).get(root).set(auth()).expect(200);
    expect((plain.body as { totals: object }).totals).not.toHaveProperty(
      "activeInPeriod",
    );
    expect(plain.body).not.toHaveProperty("periodStart");
    const wide = await request(server)
      .get(`${root}?fromDate=2000-01-01`)
      .set(auth())
      .expect(200);
    const body = wide.body as {
      periodStart: string;
      totals: { activeInPeriod: number; registered: number };
    };
    expect(body.periodStart).toBe("1999-12-31T19:00:00.000Z");
    expect(body.totals.activeInPeriod).toBeLessThanOrEqual(
      body.totals.registered,
    );
    await request(server)
      .get(`${root}?fromDate=2999-01-01`)
      .set(auth())
      .expect(400);
    await request(server)
      .get(`${root}?fromDate=2026-13-45`)
      .set(auth())
      .expect(400);
  });
});
