import { describe, expect, it } from "vitest";
import { redisReconnectDelay } from "../src/redis/redis.service";

describe("Redis reconnection", () => {
  it("keeps retrying after a service restart without unbounded delay", () => {
    expect(redisReconnectDelay(0)).toBe(100);
    expect(redisReconnectDelay(3)).toBe(800);
    expect(redisReconnectDelay(4)).toBe(1_000);
    expect(redisReconnectDelay(20)).toBe(1_000);
  });
});
