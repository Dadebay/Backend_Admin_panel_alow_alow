import { Body, Controller, Get, HttpCode, Post, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { CurrentUser, Public, Roles } from "../common/auth.decorators";
import type { AuthUser } from "../common/auth.types";
import { Role } from "../generated/prisma/client";
import {
  AnalyticsBatchDto,
  AnalyticsEventsQueryDto,
  AnalyticsPageDto,
  AnalyticsProductsDto,
  AnalyticsRangeDto,
} from "./analytics.dto";
import {
  AnalyticsAcceptedResponseDto,
  AnalyticsEventPageDto,
  AnalyticsLocationPageDto,
  AnalyticsOverviewResponseDto,
  AnalyticsProductPageDto,
} from "./analytics-response.dto";
import { AnalyticsService } from "./analytics.service";
import { AnalyticsReportsService } from "./analytics-reports.service";
import { AnalyticsUsersService } from "./analytics-users.service";
import { AppUsersQueryDto, AppUsersResponseDto } from "./analytics-users.dto";

@ApiTags("analytics")
@Controller("analytics")
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly reports: AnalyticsReportsService,
    private readonly users: AnalyticsUsersService,
  ) {}

  @Post("guest-events")
  @Public()
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Persist anonymous client observations; never accepts or infers user identity",
    description:
      "1–50 events. UUID retries are acknowledged without rewriting history. Client observations are unverified and cannot create orders or financial facts.",
  })
  @ApiOkResponse({ type: AnalyticsAcceptedResponseDto })
  guests(@Body() dto: AnalyticsBatchDto) {
    return this.analytics.ingest(null, dto);
  }

  @Post("events")
  @ApiBearerAuth()
  @Roles(...Object.values(Role))
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Persist client observations for the current active authenticated user",
  })
  @ApiOkResponse({ type: AnalyticsAcceptedResponseDto })
  ingest(@CurrentUser() actor: AuthUser, @Body() dto: AnalyticsBatchDto) {
    return this.analytics.ingest(actor, dto);
  }

  @Get("users")
  @ApiBearerAuth()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      "Owner: distinct registered customers and mobile activity by last known platform",
    description:
      "Excludes deleted, staff and assisted-only accounts. Each person has one last-known Android/iOS/unknown platform. Activity uses verified login, mobile events or device registration; disabled accounts cannot be active. Today and the last 7/30 calendar days use Asia/Ashgabat. These are accounts, not downloads or guaranteed online presence.",
  })
  @ApiOkResponse({ type: AppUsersResponseDto })
  usersSnapshot(
    @CurrentUser() actor: AuthUser,
    @Query() query: AppUsersQueryDto,
  ) {
    return this.users.snapshot(actor, query);
  }

  @Get("overview")
  @ApiBearerAuth()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      "Owner: engagement, search, screens, versions and authoritative order demand",
    description:
      "Client metrics include guests and CUSTOMER observations only. Installations are not people. Stage session counts are not attributed purchase conversion. Order amounts use creation cohorts, not cash receipts. Sparse daily buckets use Asia/Ashgabat.",
  })
  @ApiOkResponse({ type: AnalyticsOverviewResponseDto })
  overview(@CurrentUser() actor: AuthUser, @Query() query: AnalyticsRangeDto) {
    return this.reports.overview(actor, query);
  }

  @Get("products")
  @ApiBearerAuth()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      "Owner: most tapped/viewed/ordered products; cancelled orders excluded",
  })
  @ApiOkResponse({ type: AnalyticsProductPageDto })
  products(
    @CurrentUser() actor: AuthUser,
    @Query() query: AnalyticsProductsDto,
  ) {
    return this.reports.products(actor, query);
  }

  @Get("locations")
  @ApiBearerAuth()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      "Owner: order demand by snapshotted district and approximate 0.01 degree map cell",
  })
  @ApiOkResponse({ type: AnalyticsLocationPageDto })
  locations(@CurrentUser() actor: AuthUser, @Query() query: AnalyticsPageDto) {
    return this.reports.locations(actor, query);
  }

  @Get("events")
  @ApiBearerAuth()
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      "Owner: cursor-paginated durable event timeline for future analysis/export",
  })
  @ApiOkResponse({ type: AnalyticsEventPageDto })
  events(
    @CurrentUser() actor: AuthUser,
    @Query() query: AnalyticsEventsQueryDto,
  ) {
    return this.analytics.events(actor, query);
  }
}
