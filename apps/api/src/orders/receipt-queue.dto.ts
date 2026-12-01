import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsIP,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { ReceiptPrintTaskStatus } from "../generated/prisma/client";
import { ReceiptPrintPlanResponseDto } from "./orders-response.dto";
import { RECEIPT_COPY_STATUSES, RECEIPT_COPY_TYPES } from "./receipt-item-results";

export class ClaimReceiptDto {
  @ApiProperty({
    format: "uuid",
    description: "Persistent agent ID returned by dispatch-journal-v1 health",
  })
  @IsUUID()
  stationId: string;
}
export class ReceiptLeaseDto extends ClaimReceiptDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  claimToken: string;
}
export class ReceiptAgentLeaseDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  claimToken: string;
}
export class ReceiptItemCopyOutcomeDto {
  @ApiPropertyOptional({ maxLength: 80, description: "Optional groupKey from the frozen plan; copy index and item ID remain authoritative" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  groupKey?: string;

  @ApiProperty({ minimum: 0, maximum: 199 })
  @IsInt()
  @Min(0)
  @Max(199)
  copyIndex: number;

  @ApiProperty({ enum: [...RECEIPT_COPY_TYPES] })
  @IsIn(RECEIPT_COPY_TYPES)
  copyType: (typeof RECEIPT_COPY_TYPES)[number];

  @ApiProperty({ enum: [...RECEIPT_COPY_STATUSES] })
  @IsIn(RECEIPT_COPY_STATUSES)
  status: (typeof RECEIPT_COPY_STATUSES)[number];
}

export class ReceiptCopyOutcomeDto {
  @ApiPropertyOptional({ maxLength: 80, description: "Optional groupKey from the frozen plan" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  groupKey?: string;

  @ApiProperty({ minimum: 0, maximum: 199 })
  @IsInt()
  @Min(0)
  @Max(199)
  index: number;

  @ApiProperty({ enum: [...RECEIPT_COPY_TYPES] })
  @IsIn(RECEIPT_COPY_TYPES)
  copyType: (typeof RECEIPT_COPY_TYPES)[number];

  @ApiProperty({ format: "ipv4" })
  @IsIP("4")
  printerIp: string;

  @ApiProperty({ minimum: 1, maximum: 65535 })
  @IsInt()
  @Min(1)
  @Max(65535)
  printerPort: number;

  @ApiProperty({ enum: [...RECEIPT_COPY_STATUSES] })
  @IsIn(RECEIPT_COPY_STATUSES)
  status: (typeof RECEIPT_COPY_STATUSES)[number];
}

export class ReceiptItemOutcomeDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  itemId: string;

  @ApiProperty({ description: "Agent hint only; server derives delivery from SENT copies" })
  @IsBoolean()
  printed: boolean;

  @ApiProperty({ type: [ReceiptItemCopyOutcomeDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceiptItemCopyOutcomeDto)
  copies: ReceiptItemCopyOutcomeDto[];
}

export class ReceiptAgentOutcomeDto extends ReceiptAgentLeaseDto {
  @ApiPropertyOptional({ format: "date-time" })
  @IsOptional()
  @IsISO8601({ strict: true })
  reportedAt?: string;

  @ApiPropertyOptional({ type: [ReceiptCopyOutcomeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceiptCopyOutcomeDto)
  copies?: ReceiptCopyOutcomeDto[];

  @ApiPropertyOptional({ type: [ReceiptItemOutcomeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceiptItemOutcomeDto)
  items?: ReceiptItemOutcomeDto[];

  @ApiProperty({ enum: ["DELIVERED", "RETRY", "UNCERTAIN", "FAILED"] })
  @IsIn(["DELIVERED", "RETRY", "UNCERTAIN", "FAILED"])
  outcome: "DELIVERED" | "RETRY" | "UNCERTAIN" | "FAILED";

  @ApiPropertyOptional({
    enum: [
      "AGENT_UNAVAILABLE",
      "PRINTER_UNAVAILABLE",
      "DELIVERY_UNCERTAIN",
      "NO_PRINTERS",
      "JOURNAL_UNAVAILABLE",
      "INVALID_PLAN",
    ],
  })
  @IsOptional()
  @IsIn([
    "AGENT_UNAVAILABLE",
    "PRINTER_UNAVAILABLE",
    "DELIVERY_UNCERTAIN",
    "NO_PRINTERS",
    "JOURNAL_UNAVAILABLE",
    "INVALID_PLAN",
  ])
  errorCode?: string;
}
export class ReceiptOutcomeDto extends ReceiptLeaseDto {
  @ApiProperty({ enum: ["DELIVERED", "RETRY", "UNCERTAIN", "FAILED"] })
  @IsIn(["DELIVERED", "RETRY", "UNCERTAIN", "FAILED"])
  outcome: "DELIVERED" | "RETRY" | "UNCERTAIN" | "FAILED";

  @ApiPropertyOptional({
    enum: [
      "AGENT_UNAVAILABLE",
      "PRINTER_UNAVAILABLE",
      "DELIVERY_UNCERTAIN",
      "NO_PRINTERS",
      "JOURNAL_UNAVAILABLE",
      "INVALID_PLAN",
    ],
  })
  @IsOptional()
  @IsIn([
    "AGENT_UNAVAILABLE",
    "PRINTER_UNAVAILABLE",
    "DELIVERY_UNCERTAIN",
    "NO_PRINTERS",
    "JOURNAL_UNAVAILABLE",
    "INVALID_PLAN",
  ])
  errorCode?: string;
}
export class ReceiptItemRouteDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  itemId: string;

  @ApiProperty({
    type: String,
    format: "uuid",
    nullable: true,
    description: "Null prints this item only on the main cash register",
  })
  @IsOptional()
  @IsUUID()
  printerId: string | null;

  @ApiPropertyOptional({
    description:
      "Omit this order item from both the main and kitchen copies of this manual print",
  })
  @IsOptional()
  @IsBoolean()
  skip?: boolean;
}

export class ReprintReceiptDto {
  @ApiPropertyOptional({
    minimum: 0,
    maximum: 3,
    description: "Main receipt copies for this manual print only. Zero disables the main receipt; omission preserves configured defaults. Administrators only.",
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(3)
  mainCopies?: number;

  @ApiProperty({
    format: "uuid",
    description:
      "A new key means an intentional new paper copy; reuse on HTTP retry",
  })
  @IsUUID()
  idempotencyKey: string;

  @ApiPropertyOptional({ type: [ReceiptItemRouteDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReceiptItemRouteDto)
  itemRoutes?: ReceiptItemRouteDto[];
}
export class ReceiptTaskResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() orderId: string;
  @ApiProperty() orderNumber: number;
  @ApiProperty({ type: [String], description: "Dish names in this queued print task" })
  itemNames: string[];
  @ApiProperty() documentType: string;
  @ApiProperty({ enum: ReceiptPrintTaskStatus }) status: ReceiptPrintTaskStatus;
  @ApiProperty() attempts: number;
  @ApiProperty() createdAt: string;
  @ApiProperty() nextAttemptAt: string;
  @ApiProperty({ type: String, nullable: true }) stationId: string | null;
  @ApiProperty({ type: String, nullable: true }) lastError: string | null;
  @ApiProperty({ type: String, nullable: true }) deliveredAt: string | null;
}
export class ReceiptClaimResponseDto extends ReceiptTaskResponseDto {
  @ApiProperty() dispatchId: string;
  @ApiProperty() claimToken: string;
  @ApiProperty() leaseExpiresAt: string;
  @ApiProperty({ type: ReceiptPrintPlanResponseDto })
  plan: ReceiptPrintPlanResponseDto;
}
export class ReceiptClaimResultDto {
  @ApiProperty({ type: ReceiptClaimResponseDto, nullable: true })
  task: ReceiptClaimResponseDto | null;
}
export class ReceiptQueueResponseDto {
  @ApiProperty({ type: [ReceiptTaskResponseDto] })
  items: ReceiptTaskResponseDto[];
  @ApiProperty() pending: number;
  @ApiProperty() needsAttention: number;
  @ApiProperty({ enum: ["DIRECT_AGENT", "BROWSER_BRIDGE"] })
  consumerMode: "DIRECT_AGENT" | "BROWSER_BRIDGE";
}

export class ReceiptQueueHistoryResponseDto {
  @ApiProperty({ type: [ReceiptTaskResponseDto] })
  items: ReceiptTaskResponseDto[];
}

export class ReceiptActionResponseDto {
  @ApiProperty() ok: boolean;
}
