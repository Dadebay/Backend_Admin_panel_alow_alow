// Browser QA fixture for the local, isolated alofood_test database only.
// Apply migrations first. Never resets or clears an existing database.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
const require = createRequire(import.meta.url);
const db = process.env.TEST_DATABASE_URL,
  redis = process.env.TEST_REDIS_URL;
const loopback = (value) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname);
if (
  !db ||
  !loopback(db) ||
  new URL(db).pathname !== "/alofood_test" ||
  !redis ||
  !loopback(redis) ||
  new URL(redis).pathname !== "/15"
)
  throw new Error("Requires local alofood_test and Redis DB 15");
const file = resolve(
  process.env.ANALYTICS_QA_SESSION ?? "/tmp/a7-analytics-qa/session.json",
);
if (file.startsWith(resolve(process.cwd(), "../..") + "/"))
  throw new Error("Keep sessions outside repository");
Object.assign(process.env, {
  NODE_ENV: "test",
  DEPLOYMENT_ENVIRONMENT: "development",
  DATABASE_URL: db,
  REDIS_URL: redis,
  JWT_ACCESS_SECRET:
    "analytics-test-fixture-only-secret-at-least-32-characters",
  OTP_PEPPER: "analytics-test-fixture-only-otp-pepper-32-characters",
  SMS_PROVIDER: "console",
  PUSH_PROVIDER: "console",
  CORS_ORIGINS: "http://127.0.0.1:4174",
  LONG_LIVED_TEST_OTP_ENABLED: "false",
  S3_ENDPOINT: "http://localhost:9000",
  S3_ACCESS_KEY_ID: "alofood",
  S3_SECRET_ACCESS_KEY: "alofood-local-secret",
  S3_FORCE_PATH_STYLE: "true",
  ROUTING_URL: "http://127.0.0.1:9",
  GEOCODING_PRIMARY_URL: "http://127.0.0.1:9",
  GEOCODING_FALLBACK_URL: "http://127.0.0.1:9",
});
require("reflect-metadata");
const { NestFactory } = require("@nestjs/core"),
  { JwtService } = require("@nestjs/jwt");
const { AppModule } = require("../dist/src/app.module.js"),
  { configureApp } = require("../dist/src/bootstrap.js"),
  { PrismaService } = require("../dist/src/prisma/prisma.service.js");
const app = await NestFactory.create(AppModule, { logger: ["error"] });
configureApp(app);
await app.init();
const prisma = app.get(PrismaService);
if (await prisma.user.count()) {
  await app.close();
  throw new Error("QA database must be empty");
}
const owner = await prisma.user.create({
  data: {
    phone: "+99365008901",
    role: "SUPER_ADMIN",
    firstName: "Analytics QA",
  },
});
const admin = await prisma.user.create({
  data: { phone: "+99365008902", role: "ADMIN", firstName: "Forbidden QA" },
});
const customer = await prisma.user.create({
  data: { phone: "+99365008903", role: "CUSTOMER" },
});
const category = await prisma.category.create({
  data: { name: "QA category", slug: "analytics-browser-qa" },
});
const product = await prisma.product.create({
  data: {
    categoryId: category.id,
    name: "QA Kebab",
    slug: "analytics-browser-qa",
    price: 40,
    description: "Isolated QA",
  },
});
for (const [index, [quantity, status]] of [
  [2, "COOKING"],
  [1, "DELIVERED"],
  [3, "CANCELLED"],
].entries())
  await prisma.order.create({
    data: {
      number: 90000 + index,
      customerId: customer.id,
      source: "CUSTOMER_APP",
      status,
      subtotal: quantity * 40,
      total: quantity * 40 + 15,
      deliveryFee: 15,
      createdAt: new Date("2026-11-29T07:00:00Z"),
      address: "QA address",
      latitude: 37.871,
      longitude: 58.314,
      deliveryEtrapName: "QA Kopetdag",
      deliveryWelayatName: "Ahal",
      items: {
        create: {
          productId: product.id,
          productName: product.name,
          quantity,
          unitPrice: 40,
          lineTotal: quantity * 40,
        },
      },
    },
  });
const session = async (user) => ({
  accessToken: await app
    .get(JwtService)
    .signAsync({ sub: user.id, phone: user.phone, role: user.role }),
  refreshToken: "qa-refresh-unused",
  accessExpiresAt: Date.now() + 3600000,
  expiresInSeconds: 3600,
  user,
});
const sessions = {
  owner: await session(owner),
  admin: await session(admin),
  customer: await session(customer),
  productId: product.id,
};
await app.listen(4017, "127.0.0.1");
const response = await fetch("http://127.0.0.1:4017/api/v1/analytics/events", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${sessions.customer.accessToken}`,
  },
  body: JSON.stringify({
    schemaVersion: 1,
    installationId: randomUUID(),
    platform: "ANDROID",
    appVersion: "2.0.1+21",
    locale: "tk",
    events: Array.from({ length: 5 }, () => ({
      eventId: randomUUID(),
      sessionId: customer.id,
      type: "PRODUCT_TAP",
      productId: product.id,
      occurredAt: new Date().toISOString(),
    })),
  }),
});
if (!response.ok) {
  await app.close();
  throw new Error("Fixture ingestion failed");
}
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify(sessions), { mode: 0o600 });
chmodSync(file, 0o600);
console.info("Isolated analytics QA ready on 127.0.0.1:4017");
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
