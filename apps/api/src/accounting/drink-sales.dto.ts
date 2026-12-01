import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsUUID, Matches } from "class-validator";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export class DrinkSalesQueryDto {
  @ApiPropertyOptional({
    example: "2026-12-01",
    description: "First Asia/Ashgabat calendar day; defaults to today",
  })
  @IsOptional()
  @Matches(datePattern)
  fromDate?: string;

  @ApiPropertyOptional({
    example: "2026-12-01",
    description:
      "Last Asia/Ashgabat calendar day (inclusive); defaults to today",
  })
  @IsOptional()
  @Matches(datePattern)
  toDate?: string;

  @ApiPropertyOptional({
    example: "10:00",
    description:
      "Start time on fromDate (Asia/Ashgabat, HH:mm); defaults to 00:00",
  })
  @IsOptional()
  @Matches(timePattern)
  fromTime?: string;

  @ApiPropertyOptional({
    example: "23:00",
    description:
      "Exclusive end time on toDate (Asia/Ashgabat, HH:mm); defaults to the end of toDate",
  })
  @IsOptional()
  @Matches(timePattern)
  toTime?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  branchId?: string;
}

export class DrinkSalesTotalsDto {
  @ApiProperty({ description: "Drink units sold" })
  quantity: number;

  @ApiProperty({
    description: "Sum of drink line totals (before order-level discounts)",
  })
  amount: number;

  @ApiProperty({ description: "Non-cancelled orders that contain a drink" })
  orders: number;
}

export class DrinkSalesProductDto {
  @ApiProperty({ format: "uuid" })
  productId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  categoryName: string;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  amount: number;
}

export class DrinkSalesDayDto {
  @ApiProperty({ example: "2026-12-01" })
  date: string;

  @ApiProperty()
  quantity: number;

  @ApiProperty()
  amount: number;
}

export class DrinkSalesResponseDto {
  @ApiProperty({ example: "2026-12-01" })
  fromDate: string;

  @ApiProperty({ example: "2026-12-01" })
  toDate: string;

  @ApiProperty({ example: "00:00" })
  fromTime: string;

  @ApiProperty({ example: "24:00" })
  toTime: string;

  @ApiProperty({ type: String, format: "uuid", nullable: true })
  branchId: string | null;

  @ApiProperty({ type: DrinkSalesTotalsDto })
  totals: DrinkSalesTotalsDto;

  @ApiProperty({ type: [DrinkSalesProductDto] })
  products: DrinkSalesProductDto[];

  @ApiProperty({ type: [DrinkSalesDayDto] })
  days: DrinkSalesDayDto[];
}
