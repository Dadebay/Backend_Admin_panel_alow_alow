import { Module } from "@nestjs/common";
import { AccountingController } from "./accounting.controller";
import { AccountingService } from "./accounting.service";
import { AccountingInspectionService } from "./accounting-inspection.service";
import { AccountingInspectionController } from "./accounting-inspection.controller";
import { DrinkSalesController } from "./drink-sales.controller";
import { DrinkSalesService } from "./drink-sales.service";

@Module({
  controllers: [
    AccountingController,
    AccountingInspectionController,
    DrinkSalesController,
  ],
  providers: [
    AccountingService,
    AccountingInspectionService,
    DrinkSalesService,
  ],
})
export class AccountingModule {}
