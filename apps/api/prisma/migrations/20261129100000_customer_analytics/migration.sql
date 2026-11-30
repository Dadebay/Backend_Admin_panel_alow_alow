-- Append-only client observations; no TTL or cleanup drops long-term history.
CREATE TYPE "AnalyticsEventType" AS ENUM ('APP_OPEN', 'SCREEN_VIEW', 'CAFE_VIEW', 'CATEGORY_VIEW', 'PRODUCT_TAP', 'PRODUCT_VIEW', 'SEARCH', 'CART_ADD', 'CART_REMOVE', 'CART_VIEW', 'CART_CLEAR', 'CHECKOUT_START', 'CHECKOUT_ERROR', 'FAVORITE_ADD', 'FAVORITE_REMOVE', 'BANNER_TAP', 'NOTIFICATION_OPEN');
CREATE TYPE "AnalyticsPlatform" AS ENUM ('ANDROID', 'IOS', 'WEB');
CREATE TABLE "AnalyticsEvent" (
  "id" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "installationId" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "userId" UUID,
  "actorRole" "Role",
  "type" "AnalyticsEventType" NOT NULL,
  "schemaVersion" INTEGER NOT NULL DEFAULT 1,
  "platform" "AnalyticsPlatform" NOT NULL,
  "appVersion" VARCHAR(40) NOT NULL,
  "locale" VARCHAR(20) NOT NULL,
  "screen" VARCHAR(60),
  "productId" UUID,
  "productName" VARCHAR(160),
  "variantId" UUID,
  "variantName" VARCHAR(120),
  "categoryId" UUID,
  "categoryName" VARCHAR(100),
  "cafeId" UUID,
  "cafeName" VARCHAR(120),
  "bannerId" UUID,
  "searchQuery" VARCHAR(100),
  "quantity" INTEGER,
  "resultCount" INTEGER,
  "errorCode" VARCHAR(40),
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AnalyticsEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AnalyticsEvent_installationId_eventId_key" ON "AnalyticsEvent"("installationId", "eventId");
CREATE INDEX "AnalyticsEvent_occurredAt_type_idx" ON "AnalyticsEvent"("occurredAt", "type");
CREATE INDEX "AnalyticsEvent_productId_occurredAt_idx" ON "AnalyticsEvent"("productId", "occurredAt");
CREATE INDEX "AnalyticsEvent_userId_occurredAt_idx" ON "AnalyticsEvent"("userId", "occurredAt");
CREATE INDEX "AnalyticsEvent_installationId_sessionId_occurredAt_idx" ON "AnalyticsEvent"("installationId", "sessionId", "occurredAt");
CREATE INDEX "AnalyticsEvent_receivedAt_id_idx" ON "AnalyticsEvent"("receivedAt", "id");
