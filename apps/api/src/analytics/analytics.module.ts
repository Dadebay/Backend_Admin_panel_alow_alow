import { Module } from "@nestjs/common";
import { AnalyticsController } from "./analytics.controller";
import { AnalyticsService } from "./analytics.service";
import { AnalyticsReportsService } from "./analytics-reports.service";
import { AnalyticsUsersService } from "./analytics-users.service";

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AnalyticsReportsService, AnalyticsUsersService],
})
export class AnalyticsModule {}
