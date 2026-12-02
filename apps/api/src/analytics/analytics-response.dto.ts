import { ApiProperty } from "@nestjs/swagger";
import {
  AnalyticsEventType,
  AnalyticsPlatform,
  OrderSource,
  Role,
} from "../generated/prisma/client";

export class AnalyticsAcceptedResponseDto {
  @ApiProperty({ type: [String] })
  acceptedEventIds: string[];

  @ApiProperty({})
  inserted: number;

  @ApiProperty({})
  duplicates: number;
}

export class AnalyticsEngagementResponseDto {
  @ApiProperty({})
  events: number;

  @ApiProperty({})
  installations: number;

  @ApiProperty({})
  signedInUsers: number;

  @ApiProperty({})
  sessions: number;

  @ApiProperty({ type: String, format: "date-time", nullable: true })
  firstEventAt: string | null;
}

export class AnalyticsOrderMetricsDto {
  @ApiProperty({})
  created: number;

  @ApiProperty({})
  cancelled: number;

  @ApiProperty({})
  accepted: number;

  @ApiProperty({})
  customers: number;

  @ApiProperty({})
  orderedFoodAmount: number;

  @ApiProperty({})
  orderedDeliveryAmount: number;
}

export class AnalyticsEventCountDto {
  @ApiProperty({ enum: AnalyticsEventType })
  type: AnalyticsEventType;

  @ApiProperty({})
  count: number;

  @ApiProperty({})
  sessions: number;
}

export class AnalyticsDayDto {
  @ApiProperty({})
  date: string;

  @ApiProperty({})
  events: number;

  @ApiProperty({})
  installations: number;

  @ApiProperty({})
  orders: number;

  @ApiProperty({})
  cancelled: number;
}

export class AnalyticsHourDto {
  @ApiProperty({})
  weekday: number;

  @ApiProperty({})
  hour: number;

  @ApiProperty({})
  orders: number;
}

export class AnalyticsSearchDto {
  @ApiProperty({})
  query: string;

  @ApiProperty({})
  count: number;
}

export class AnalyticsScreenDto {
  @ApiProperty({})
  screen: string;

  @ApiProperty({})
  views: number;
}

export class AnalyticsVersionDto {
  @ApiProperty({ enum: AnalyticsPlatform })
  platform: AnalyticsPlatform;

  @ApiProperty({})
  appVersion: string;

  @ApiProperty({})
  locale: string;

  @ApiProperty({})
  installations: number;

  @ApiProperty({})
  events: number;
}

export class AnalyticsOverviewResponseDto {
  @ApiProperty({ format: "date-time" })
  periodStart: string;

  @ApiProperty({ format: "date-time" })
  periodEnd: string;

  @ApiProperty({})
  timeZone: string;

  @ApiProperty({ enum: OrderSource })
  source: OrderSource;

  @ApiProperty({ type: AnalyticsEngagementResponseDto })
  engagement: AnalyticsEngagementResponseDto;

  @ApiProperty({ type: AnalyticsOrderMetricsDto })
  orders: AnalyticsOrderMetricsDto;

  @ApiProperty({ type: [AnalyticsEventCountDto] })
  eventTypes: AnalyticsEventCountDto[];

  @ApiProperty({ type: [AnalyticsDayDto] })
  daily: AnalyticsDayDto[];

  @ApiProperty({ type: [AnalyticsHourDto] })
  orderHours: AnalyticsHourDto[];

  @ApiProperty({ type: [AnalyticsSearchDto] })
  searches: AnalyticsSearchDto[];

  @ApiProperty({ type: [AnalyticsScreenDto] })
  screens: AnalyticsScreenDto[];

  @ApiProperty({ type: [AnalyticsVersionDto] })
  appVersions: AnalyticsVersionDto[];
}

export class AnalyticsProductResponseDto {
  @ApiProperty({ format: "uuid" })
  productId: string;

  @ApiProperty({})
  name: string;

  @ApiProperty({})
  taps: number;

  @ApiProperty({})
  views: number;

  @ApiProperty({})
  cartAdds: number;

  @ApiProperty({})
  favoriteAdds: number;

  @ApiProperty({})
  orders: number;

  @ApiProperty({})
  quantity: number;

  @ApiProperty({
    description:
      "Order line amount before order-level discounts, excluding delivery; not received cash",
  })
  orderedLineAmount: number;
}

export class AnalyticsProductPageDto {
  @ApiProperty({ type: [AnalyticsProductResponseDto] })
  items: AnalyticsProductResponseDto[];

  @ApiProperty({})
  page: number;

  @ApiProperty({})
  hasMore: boolean;
}

export class AnalyticsLocationResponseDto {
  @ApiProperty({ type: String, nullable: true })
  welayat: string | null;

  @ApiProperty({ type: String, nullable: true })
  district: string | null;

  @ApiProperty({
    type: String,
    description: "Address of the latest order inside this ~1 km cell",
  })
  address: string;

  @ApiProperty({ type: Number, nullable: true })
  latitudeCenter: number | null;

  @ApiProperty({ type: Number, nullable: true })
  longitudeCenter: number | null;

  @ApiProperty({})
  orders: number;

  @ApiProperty({})
  customers: number;

  @ApiProperty({})
  orderedFoodAmount: number;

  @ApiProperty({})
  orderedDeliveryAmount: number;
}

export class AnalyticsLocationPageDto {
  @ApiProperty({ type: [AnalyticsLocationResponseDto] })
  items: AnalyticsLocationResponseDto[];

  @ApiProperty({})
  page: number;

  @ApiProperty({})
  gridDegrees: number;

  @ApiProperty({})
  hasMore: boolean;
}

export class AnalyticsStoredEventDto {
  @ApiProperty({ format: "uuid" })
  id: string;

  @ApiProperty({ format: "uuid" })
  eventId: string;

  @ApiProperty({ format: "uuid" })
  installationId: string;

  @ApiProperty({ format: "uuid" })
  sessionId: string;

  @ApiProperty({ type: String, nullable: true })
  userId: string | null;

  @ApiProperty({ enum: Role, nullable: true })
  actorRole: Role | null;

  @ApiProperty({ enum: AnalyticsEventType })
  type: AnalyticsEventType;

  @ApiProperty({})
  schemaVersion: number;

  @ApiProperty({ enum: AnalyticsPlatform })
  platform: AnalyticsPlatform;

  @ApiProperty({})
  appVersion: string;

  @ApiProperty({})
  locale: string;

  @ApiProperty({ type: String, nullable: true })
  screen: string | null;

  @ApiProperty({ type: String, nullable: true })
  productId: string | null;

  @ApiProperty({ type: String, nullable: true })
  productName: string | null;

  @ApiProperty({ type: String, nullable: true })
  variantId: string | null;

  @ApiProperty({ type: String, nullable: true })
  variantName: string | null;

  @ApiProperty({ type: String, nullable: true })
  categoryId: string | null;

  @ApiProperty({ type: String, nullable: true })
  categoryName: string | null;

  @ApiProperty({ type: String, nullable: true })
  cafeId: string | null;

  @ApiProperty({ type: String, nullable: true })
  cafeName: string | null;

  @ApiProperty({ type: String, nullable: true })
  bannerId: string | null;

  @ApiProperty({ type: String, nullable: true })
  searchQuery: string | null;

  @ApiProperty({ type: String, nullable: true })
  errorCode: string | null;

  @ApiProperty({ type: Number, nullable: true })
  quantity: number | null;

  @ApiProperty({ type: Number, nullable: true })
  resultCount: number | null;

  @ApiProperty({ format: "date-time" })
  occurredAt: string;

  @ApiProperty({ format: "date-time" })
  receivedAt: string;
}

export class AnalyticsEventPageDto {
  @ApiProperty({ type: [AnalyticsStoredEventDto] })
  items: AnalyticsStoredEventDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor: string | null;
}
