import { Module } from "@nestjs/common";
import { TrackingController } from "./tracking.controller";
import { TrackingService } from "./tracking.service";
import { TrackingLiveService } from "./tracking-live.service";
import { CourierStatsService } from "./courier-stats.service";

@Module({
  controllers: [TrackingController],
  providers: [TrackingService, TrackingLiveService, CourierStatsService],
  exports: [TrackingService],
})
export class TrackingModule {}
