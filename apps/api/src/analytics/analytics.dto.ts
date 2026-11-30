import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import {
  AnalyticsEventType,
  AnalyticsPlatform,
  OrderSource,
} from "../generated/prisma/client";

export class AnalyticsEventDto {
  @ApiProperty({
    format: "uuid",
    description: "Stable event UUID, reused on retries",
  })
  @IsUUID()
  eventId: string;

  @ApiProperty({ format: "uuid" })
  @IsUUID()
  sessionId: string;

  @ApiProperty({ enum: AnalyticsEventType })
  @IsEnum(AnalyticsEventType)
  type: AnalyticsEventType;

  @ApiProperty({
    format: "date-time",
    description:
      "UTC occurrence time, up to 30 days offline and 5 minutes ahead",
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  occurredAt: string;

  @ApiPropertyOptional({
    maxLength: 60,
    description: "Stable screen key, never route arguments or user text",
  })
  @IsOptional()
  @Matches(/^[a-z][a-z0-9_]{0,59}$/)
  screen?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  cafeId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  bannerId?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  searchQuery?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 999 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  quantity?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  resultCount?: number;

  @ApiPropertyOptional({
    enum: ["NETWORK", "VALIDATION", "UNAVAILABLE", "UNKNOWN"],
  })
  @IsOptional()
  @IsIn(["NETWORK", "VALIDATION", "UNAVAILABLE", "UNKNOWN"])
  errorCode?: string;
}

export class AnalyticsBatchDto {
  @ApiProperty({ enum: [1], default: 1 })
  @Equals(1)
  schemaVersion: number;

  @ApiProperty({
    format: "uuid",
    description: "Random app-owned UUID, never FCM token or hardware ID",
  })
  @IsUUID()
  installationId: string;

  @ApiProperty({ enum: AnalyticsPlatform })
  @IsEnum(AnalyticsPlatform)
  platform: AnalyticsPlatform;

  @ApiProperty({ maxLength: 40, example: "2.0.1+21" })
  @Matches(/^[a-zA-Z0-9.+_-]{1,40}$/)
  appVersion: string;

  @ApiProperty({ maxLength: 20, example: "ru" })
  @Matches(/^[a-z]{2,3}(?:[-_][a-zA-Z0-9]{2,8}){0,2}$/)
  @MaxLength(20)
  locale: string;

  @ApiProperty({ type: [AnalyticsEventDto], minItems: 1, maxItems: 50 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((event: AnalyticsEventDto) => event.eventId)
  @ValidateNested({ each: true })
  @Type(() => AnalyticsEventDto)
  events: AnalyticsEventDto[];
}

export class AnalyticsRangeDto {
  @ApiPropertyOptional({
    example: "2026-01-01",
    description: "Ashgabat calendar date; defaults to last 30 days inclusive",
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate?: string;

  @ApiPropertyOptional({
    example: "2027-12-31",
    description: "Inclusive calendar date; maximum range 1096 days",
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate?: string;

  @ApiPropertyOptional({
    enum: OrderSource,
    description: "Only affects order metrics; default CUSTOMER_APP",
  })
  @IsOptional()
  @IsEnum(OrderSource)
  source: OrderSource = OrderSource.CUSTOMER_APP;
}

export class AnalyticsPageDto extends AnalyticsRangeDto {
  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 100000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page = 1;

  @ApiPropertyOptional({ default: 25, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 25;
}

export class AnalyticsProductsDto extends AnalyticsPageDto {
  @ApiPropertyOptional({
    enum: ["taps", "views", "orders", "quantity"],
    default: "taps",
  })
  @IsOptional()
  @IsIn(["taps", "views", "orders", "quantity"])
  sort: "taps" | "views" | "orders" | "quantity" = "taps";
}

export class AnalyticsEventsQueryDto extends AnalyticsRangeDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "Last server event id from nextCursor",
  })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  installationId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({ enum: AnalyticsEventType })
  @IsOptional()
  @IsEnum(AnalyticsEventType)
  type?: AnalyticsEventType;
}
