import { Controller, Get, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { AdminPages, Roles } from "../common/auth.decorators";
import { AdminPage, Role } from "../generated/prisma/client";
import { DrinkSalesQueryDto, DrinkSalesResponseDto } from "./drink-sales.dto";
import { DrinkSalesService } from "./drink-sales.service";

@ApiTags("accounting")
@ApiBearerAuth()
@Controller("accounting")
export class DrinkSalesController {
  constructor(private readonly drinkSales: DrinkSalesService) {}

  @Get("drink-sales")
  @Roles(Role.OPERATOR, Role.ADMIN)
  @AdminPages(AdminPage.DRINK_SALES)
  @ApiOperation({
    summary:
      "Read drink units and revenue for a period (categories flagged isDrink); cancelled orders excluded, basis is order creation time in Asia/Ashgabat",
  })
  @ApiOkResponse({ type: DrinkSalesResponseDto })
  report(@Query() query: DrinkSalesQueryDto) {
    return this.drinkSales.report(query);
  }
}
