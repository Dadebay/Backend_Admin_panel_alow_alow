import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Header,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { AdminPages, CurrentUser, Roles } from "../common/auth.decorators";
import type { AuthUser } from "../common/auth.types";
import { AdminPage, Role } from "../generated/prisma/client";
import {
  CreateStaffDto,
  LoginAttemptsQueryDto,
  UpdateStaffDto,
} from "./users.dto";
import {
  CourierSummaryResponseDto,
  RecentLoginResponseDto,
  LoginAttemptsResponseDto,
  LoginAttemptOtpResponseDto,
  StaffMutationResponseDto,
  StaffResponseDto,
  CustomerCountsResponseDto,
} from "./users-response.dto";
import { UsersService } from "./users.service";

@ApiTags("staff")
@ApiBearerAuth()
@Controller("staff")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get("customer-counts")
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  @AdminPages(AdminPage.LOGIN_ATTEMPTS)
  @ApiOkResponse({ type: CustomerCountsResponseDto })
  customerCounts() {
    return this.users.customerCounts();
  }

  @Get("login-attempts")
  @Header("Cache-Control", "no-store")
  @Roles(Role.ADMIN, Role.SUPER_ADMIN)
  @AdminPages(AdminPage.LOGIN_ATTEMPTS)
  @ApiOkResponse({ type: LoginAttemptsResponseDto })
  loginAttempts(
    @CurrentUser() actor: AuthUser,
    @Query() query: LoginAttemptsQueryDto,
  ) {
    return this.users.loginAttempts(actor, query);
  }

  @Post("login-attempts/:id/otp")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary: "Reveal an active OTP to the owner with an audit record",
  })
  @ApiOkResponse({ type: LoginAttemptOtpResponseDto })
  revealOtp(
    @CurrentUser() actor: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.users.revealLoginOtp(actor, id);
  }

  @Get()
  @Roles(Role.ADMIN, Role.OPERATOR, Role.ACCOUNTANT)
  @AdminPages(AdminPage.STAFF)
  @ApiOkResponse({ type: [StaffResponseDto] })
  list(@Query("role") role?: Role) {
    return this.users.list(role);
  }

  @Get("couriers")
  @Roles(Role.ADMIN, Role.OPERATOR)
  @AdminPages(AdminPage.ORDERS, AdminPage.COURIER_MAP)
  @ApiOkResponse({ type: [CourierSummaryResponseDto] })
  couriers() {
    return this.users.couriers();
  }

  @Get("recent-logins")
  @Roles(Role.ADMIN)
  @AdminPages(AdminPage.STAFF)
  @ApiOkResponse({ type: [RecentLoginResponseDto] })
  recentLogins() {
    return this.users.recentLogins();
  }

  @Post()
  @Roles(Role.ADMIN)
  @AdminPages(AdminPage.STAFF)
  @ApiCreatedResponse({ type: StaffMutationResponseDto })
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateStaffDto) {
    return this.users.create(actor, dto);
  }

  @Patch(":id")
  @Roles(Role.ADMIN)
  @AdminPages(AdminPage.STAFF)
  @ApiOkResponse({ type: StaffMutationResponseDto })
  update(
    @CurrentUser() actor: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffDto,
  ) {
    return this.users.update(actor, id, dto);
  }
  @Delete(":id")
  @HttpCode(204)
  @Roles(Role.ADMIN)
  @AdminPages(AdminPage.STAFF)
  @ApiOperation({
    summary:
      "Remove staff from lists and revoke access, preserving business history",
  })
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() actor: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    await this.users.remove(actor, id);
  }
}
