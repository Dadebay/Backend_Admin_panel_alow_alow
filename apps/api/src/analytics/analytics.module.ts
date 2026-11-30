import { Module } from "@nestjs/common";
import { AnalyticsController } from "./analytics.controller";
import { AnalyticsService } from "./analytics.service";
import { AnalyticsReportsService } from "./analytics-reports.service";

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AnalyticsReportsService],
})
export class AnalyticsModule {}
