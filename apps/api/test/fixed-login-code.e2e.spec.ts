import type { ConfigService } from "@nestjs/config";
import { randomInt } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { OtpService } from "../src/auth/otp.service";
import type { AppEnv } from "../src/config/env";
import { RedisService } from "../src/redis/redis.service";

const phone = `+9936${randomInt(1_000_000, 10_000_000)}`;
const config = (expiresAt: string) => {
  const values: Record<string, unknown> = {
    REDIS_URL: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
    OTP_PEPPER: `fixed-code-test-${phone}`,
    LONG_LIVED_TEST_OTP_ENABLED: true,
    LONG_LIVED_TEST_OTP_PHONES: phone,
    LONG_LIVED_TEST_OTP_CODE: "042697",
    LONG_LIVED_TEST_OTP_EXPIRES_AT: expiresAt,
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService<
    AppEnv,
    true
  >;
};
const redis = new RedisService(config("never"));

beforeAll(() => redis.onModuleInit());
afterAll(() => redis.onModuleDestroy());

it("keeps the fixed code until too many wrong guesses, then uses SMS codes", async () => {
  const otp = new OtpService(redis, config("never"));
  const issue = () => otp.issue(phone);

  expect(await issue()).toMatchObject({
    code: "042697",
    usesLongLivedTestCode: true,
  });
  expect(await otp.verify(phone, "042697")).toBe("valid");

  // Guessing across fresh challenges must not reset the count.
  for (let challenge = 0; challenge < 4; challenge++) {
    expect((await issue()).usesLongLivedTestCode).toBe(true);
    for (let guess = 0; guess < 5; guess++)
      expect(await otp.verify(phone, "000000")).toBe("incorrect");
  }
  const fallback = await issue();
  expect(fallback.usesLongLivedTestCode).toBe(false);
  expect(await otp.verify(phone, fallback.code)).toBe("valid");
});

it("returns to SMS codes after a dated expiry", async () => {
  const otp = new OtpService(redis, config("2026-01-01T00:00:00Z"));
  expect((await otp.issue(phone)).usesLongLivedTestCode).toBe(false);
});
