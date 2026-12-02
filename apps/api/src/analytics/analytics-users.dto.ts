import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, Matches } from "class-validator";

export class AppUsersQueryDto {
  @ApiPropertyOptional({
    example: "2026-06-01",
    description:
      "Asia/Ashgabat calendar day. When set, the response adds activeInPeriod: accounts active since the start of that day.",
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate?: string;
}

export class AppUserCountsDto {
  @ApiProperty() registered: number;
  @ApiProperty() activeToday: number;
  @ApiProperty() active7Days: number;
  @ApiProperty() active30Days: number;
  @ApiPropertyOptional({
    description:
      "Active since fromDate; present only when fromDate is requested",
  })
  activeInPeriod?: number;
}

export class AppUserPlatformDto extends AppUserCountsDto {
  @ApiProperty({ enum: ["ANDROID", "IOS", "UNKNOWN"] })
  platform: "ANDROID" | "IOS" | "UNKNOWN";
}

export class AppUsersResponseDto {
  @ApiProperty({ format: "date-time" }) asOf: string;
  @ApiProperty() timeZone: string;
  @ApiProperty({ format: "date-time" }) todayStart: string;
  @ApiProperty({ format: "date-time" }) last7DaysStart: string;
  @ApiProperty({ format: "date-time" }) last30DaysStart: string;
  @ApiPropertyOptional({
    format: "date-time",
    description: "Start of the requested fromDate",
  })
  periodStart?: string;
  @ApiProperty({ type: AppUserCountsDto }) totals: AppUserCountsDto;
  @ApiProperty({ type: [AppUserPlatformDto] }) platforms: AppUserPlatformDto[];
}
