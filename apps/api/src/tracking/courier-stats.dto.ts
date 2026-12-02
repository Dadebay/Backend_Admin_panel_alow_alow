import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, Matches } from "class-validator";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export class CourierStatsQueryDto {
  @ApiPropertyOptional({
    example: "2026-12-01",
    description: "First Asia/Ashgabat day; defaults to today",
  })
  @IsOptional()
  @Matches(datePattern)
  fromDate?: string;

  @ApiPropertyOptional({
    example: "2026-12-02",
    description:
      "Last Asia/Ashgabat day (inclusive); defaults to fromDate or today",
  })
  @IsOptional()
  @Matches(datePattern)
  toDate?: string;
}

export class CourierStatsRowDto {
  @ApiProperty({ format: "uuid" })
  courierId: string;

  @ApiProperty({ type: String, nullable: true })
  firstName: string | null;

  @ApiProperty({ type: String, nullable: true })
  lastName: string | null;

  @ApiProperty()
  phone: string;

  @ApiProperty({ description: "Orders delivered in the period" })
  orders: number;

  @ApiProperty({
    description: "Delivery fees (eltip beriş tölegi) of those orders",
  })
  deliveryAmount: number;

  @ApiProperty({
    description: "Food amount (order total minus delivery) of those orders",
  })
  foodAmount: number;
}

export class CourierStatsResponseDto {
  @ApiProperty({ example: "2026-12-01" })
  fromDate: string;

  @ApiProperty({ example: "2026-12-02" })
  toDate: string;

  @ApiProperty({ type: [CourierStatsRowDto] })
  couriers: CourierStatsRowDto[];

  @ApiProperty()
  totalOrders: number;

  @ApiProperty()
  totalDeliveryAmount: number;
}
