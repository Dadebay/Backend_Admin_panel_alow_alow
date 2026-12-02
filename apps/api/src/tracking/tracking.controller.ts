import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Query,
  ParseUUIDPipe,
  Put,
  Sse,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from "@nestjs/swagger";
import { AdminPages, CurrentUser, Roles } from "../common/auth.decorators";
import type { AuthUser } from "../common/auth.types";
import { AdminPage, Role } from "../generated/prisma/client";
import {
  DispatchSnapshotDto,
  DispatchLiveEventDto,
  StopCourierLocationResponseDto,
  UpdateCourierLocationDto,
  UpdateCourierLocationResponseDto,
} from "./tracking.dto";
import { TrackingService } from "./tracking.service";
import {
  CourierStatsQueryDto,
  CourierStatsResponseDto,
} from "./courier-stats.dto";
import { CourierStatsService } from "./courier-stats.service";

@ApiTags("tracking")
@ApiBearerAuth()
@Controller("tracking")
export class TrackingController {
  constructor(
    private readonly tracking: TrackingService,
    private readonly courierStats: CourierStatsService,
  ) {}

  @Put("me/location")
  @Roles(Role.COURIER)
  @AdminPages(AdminPage.COURIER_WORKSPACE)
  @ApiOperation({
    summary:
      "Publish courier GPS about every 15 seconds for the complete courier shift",
  })
  @ApiOkResponse({ type: UpdateCourierLocationResponseDto })
  updateLocation(
    @CurrentUser() courier: AuthUser,
    @Body() dto: UpdateCourierLocationDto,
  ) {
    return this.tracking.updateLocation(courier, dto);
  }

  @Delete("me/location")
  @Roles(Role.COURIER)
  @AdminPages(AdminPage.COURIER_WORKSPACE)
  @ApiOperation({ summary: "Stop sharing the authenticated courier location" })
  @ApiOkResponse({ type: StopCourierLocationResponseDto })
  stopSharing(@CurrentUser() courier: AuthUser) {
    return this.tracking.stopSharing(courier);
  }

  @Get("dispatch")
  @Roles(Role.OPERATOR, Role.ADMIN)
  @AdminPages(AdminPage.COURIER_MAP)
  @ApiOperation({
    summary:
      "Get active couriers, their latest locations, delivery stops and customer details",
  })
  @ApiOkResponse({ type: DispatchSnapshotDto })
  dispatch() {
    return this.tracking.getDispatchSnapshot();
  }

  @Get("courier-stats")
  @Roles(Role.OPERATOR, Role.ADMIN)
  @AdminPages(AdminPage.COURIER_MAP)
  @ApiOperation({
    summary:
      "Rank couriers by orders delivered in a period with delivery fees and food amount (read only)",
  })
  @ApiOkResponse({ type: CourierStatsResponseDto })
  courierStatsReport(@Query() query: CourierStatsQueryDto) {
    return this.courierStats.report(query);
  }

  @Get("orders/:orderId/courier-location")
  @Roles(Role.CUSTOMER)
  @ApiOperation({
    summary: "Get the current customer's courier location for one order",
  })
  customerCourierLocation(
    @CurrentUser() customer: AuthUser,
    @Param("orderId", ParseUUIDPipe) orderId: string,
  ) {
    return this.tracking.customerCourierLocation(customer, orderId);
  }

  @Sse("dispatch/live")
  @Roles(Role.OPERATOR, Role.ADMIN)
  @AdminPages(AdminPage.COURIER_MAP)
  @Header("Cache-Control", "no-cache, no-transform")
  @Header("X-Accel-Buffering", "no")
  @ApiOperation({
    summary: "Stream accepted courier GPS updates to authorized dispatchers",
  })
  @ApiProduces("text/event-stream")
  @ApiOkResponse({ type: DispatchLiveEventDto })
  dispatchLive() {
    return this.tracking.dispatchLive();
  }
}
