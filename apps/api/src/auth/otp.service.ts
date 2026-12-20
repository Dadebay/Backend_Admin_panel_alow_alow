import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
} from "node:crypto";
import type { AppEnv } from "../config/env";
import { RedisService } from "../redis/redis.service";

const OTP_TTL_SECONDS = 5 * 60;
const OTP_MAX_ATTEMPTS = 5;
// A fixed code can be guessed across many challenges, so wrong guesses are also
// counted per phone. At the limit that phone gets random SMS codes again.
const FIXED_CODE_MAX_FAILURES = 20;
const FIXED_CODE_FAILURE_WINDOW_SECONDS = 24 * 60 * 60;

const RECORD_FAILURE_SCRIPT = `
local failures = redis.call("INCR", KEYS[1])
if failures == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return failures
`;

const READ_FAILURES_SCRIPT = `
return tonumber(redis.call("GET", KEYS[1]) or "0")
`;

const ISSUE_SCRIPT = `
redis.call("HSET", KEYS[1],
  "codeHash", ARGV[1],
  "attempts", "0",
  "requestId", ARGV[2],
  "encryptedCode", ARGV[4]
)
redis.call("EXPIRE", KEYS[1], ARGV[3])
return 1
`;

const VERIFY_SCRIPT = `
local stored = redis.call("HGET", KEYS[1], "codeHash")
if not stored then
  return -1
end
local attempts = tonumber(redis.call("HGET", KEYS[1], "attempts") or "0")
if attempts >= tonumber(ARGV[2]) then
  redis.call("DEL", KEYS[1])
  return -1
end
if stored ~= ARGV[1] then
  attempts = redis.call("HINCRBY", KEYS[1], "attempts", 1)
  if attempts >= tonumber(ARGV[2]) then
    redis.call("DEL", KEYS[1])
  end
  return 0
end
redis.call("DEL", KEYS[1])
return 1
`;

const CANCEL_SCRIPT = `
if redis.call("HGET", KEYS[1], "requestId") ~= ARGV[1] then
  return 0
end
redis.call("DEL", KEYS[1])
return 1
`;

const REVEAL_SCRIPT = `
if redis.call("HGET", KEYS[1], "requestId") ~= ARGV[1] then return nil end
local ttl = redis.call("PTTL", KEYS[1])
local payload = redis.call("HGET", KEYS[1], "encryptedCode")
if ttl <= 0 or not payload then return nil end
return {payload, ttl}
`;

export type OtpVerification = "valid" | "incorrect" | "unavailable";

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly pepper: string;
  private readonly longLivedTestOtp: {
    phones: Set<string>;
    code: string;
    expiresAt: number;
  } | null;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService<AppEnv, true>,
  ) {
    this.pepper = config.get("OTP_PEPPER", { infer: true });
    this.longLivedTestOtp = config.get("LONG_LIVED_TEST_OTP_ENABLED", {
      infer: true,
    })
      ? {
          phones: new Set(
            config
              .get("LONG_LIVED_TEST_OTP_PHONES", { infer: true })
              .split(",")
              .map((phone) => phone.trim())
              .filter(Boolean),
          ),
          code: config.get("LONG_LIVED_TEST_OTP_CODE", { infer: true }),
          expiresAt: parseExpiry(
            config.get("LONG_LIVED_TEST_OTP_EXPIRES_AT", { infer: true }),
          ),
        }
      : null;
  }

  private usesFixedCode(phone: string) {
    return Boolean(
      this.longLivedTestOtp &&
      this.longLivedTestOtp.phones.has(phone) &&
      this.longLivedTestOtp.expiresAt > Date.now(),
    );
  }

  async issue(phone: string) {
    const requestId = randomUUID();
    let usesLongLivedTestCode: boolean;
    let code: string;
    try {
      usesLongLivedTestCode =
        this.usesFixedCode(phone) &&
        (await this.redis.evalNumber(
          READ_FAILURES_SCRIPT,
          [this.failuresKey(phone)],
          [],
        )) < FIXED_CODE_MAX_FAILURES;
      code = usesLongLivedTestCode
        ? this.longLivedTestOtp!.code
        : String(randomInt(100_000, 1_000_000));
      await this.redis.evalNumber(
        ISSUE_SCRIPT,
        [this.challengeKey(phone)],
        [
          this.codeHash(phone, code),
          requestId,
          String(OTP_TTL_SECONDS),
          this.encryptCode(code, requestId),
        ],
      );
    } catch {
      this.logger.error("Could not create an OTP challenge");
      throw new ServiceUnavailableException(
        "Authentication service is temporarily unavailable",
      );
    }

    return {
      code,
      requestId,
      expiresInSeconds: OTP_TTL_SECONDS,
      usesLongLivedTestCode,
    };
  }

  async verify(phone: string, code: string): Promise<OtpVerification> {
    let result: number;
    try {
      result = await this.redis.evalNumber(
        VERIFY_SCRIPT,
        [this.challengeKey(phone)],
        [this.codeHash(phone, code), String(OTP_MAX_ATTEMPTS)],
      );
      if (result === 0 && this.usesFixedCode(phone)) {
        await this.redis.evalNumber(
          RECORD_FAILURE_SCRIPT,
          [this.failuresKey(phone)],
          [String(FIXED_CODE_FAILURE_WINDOW_SECONDS)],
        );
      }
    } catch {
      this.logger.error("Could not verify an OTP challenge");
      throw new ServiceUnavailableException(
        "Authentication service is temporarily unavailable",
      );
    }
    if (result === 1) return "valid";
    if (result === 0) return "incorrect";
    return "unavailable";
  }

  async cancel(phone: string, requestId: string) {
    try {
      await this.redis.evalNumber(
        CANCEL_SCRIPT,
        [this.challengeKey(phone)],
        [requestId],
      );
    } catch {
      this.logger.error("Could not roll back an undelivered OTP challenge");
    }
  }

  async reveal(phone: string, requestId: string) {
    const unavailable = { code: null, expiresAt: null };
    try {
      const value = await this.redis.eval(
        REVEAL_SCRIPT,
        [this.challengeKey(phone)],
        [requestId],
      );
      if (
        !Array.isArray(value) ||
        typeof value[0] !== "string" ||
        typeof value[1] !== "number"
      )
        return unavailable;
      const payload = Buffer.from(value[0], "base64url");
      if (payload.length < 29) return unavailable;
      const decipher = createDecipheriv(
        "aes-256-gcm",
        this.disclosureKey(),
        payload.subarray(0, 12),
      );
      decipher.setAAD(Buffer.from(requestId));
      decipher.setAuthTag(payload.subarray(12, 28));
      const code = Buffer.concat([
        decipher.update(payload.subarray(28)),
        decipher.final(),
      ]).toString("utf8");
      if (!/^(?:\d{4}|\d{6})$/.test(code)) return unavailable;
      return { code, expiresAt: new Date(Date.now() + value[1]).toISOString() };
    } catch {
      this.logger.error("Could not read an active OTP challenge");
      throw new ServiceUnavailableException(
        "Authentication service is temporarily unavailable",
      );
    }
  }

  private disclosureKey() {
    return createHmac("sha256", this.pepper)
      .update("alowalow:otp:owner-disclosure:v1")
      .digest();
  }

  private encryptCode(code: string, requestId: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.disclosureKey(), iv);
    cipher.setAAD(Buffer.from(requestId));
    const ciphertext = Buffer.concat([
      cipher.update(code, "utf8"),
      cipher.final(),
    ]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString(
      "base64url",
    );
  }

  private challengeKey(phone: string) {
    return `alowalow:otp:challenge:${this.phoneHash(phone)}`;
  }

  private failuresKey(phone: string) {
    return `alowalow:otp:fixed-code-failures:${this.phoneHash(phone)}`;
  }

  private phoneHash(phone: string) {
    return createHmac("sha256", this.pepper).update(phone).digest("hex");
  }

  private codeHash(phone: string, code: string) {
    return createHmac("sha256", this.pepper)
      .update(`${phone}:${code}`)
      .digest("hex");
  }
}

function parseExpiry(value: string) {
  return value === "never" ? Infinity : Date.parse(value);
}
