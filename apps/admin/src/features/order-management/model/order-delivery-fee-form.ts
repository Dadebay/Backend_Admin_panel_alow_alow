import { z } from "zod";
import type { Translate } from "@/src/shared/i18n";

export function orderDeliveryFeeFormSchema(t: Translate) {
  return z.object({
    deliveryFee: z
      .string()
      .trim()
      .regex(/^\d+(?:[.,]\d{1,2})?$/, t("deliveryFee.invalidAmount"))
      .transform((value) => Number(value.replace(",", ".")))
      .pipe(
        z
          .number()
          .min(0, t("deliveryFee.invalidAmount"))
          .max(10000, t("deliveryFee.invalidAmount")),
      ),
    reason: z
      .string()
      .trim()
      .min(5, t("deliveryFee.invalidReason"))
      .max(200, t("deliveryFee.invalidReason")),
  });
}
export type OrderDeliveryFeeFormInput = z.input<
  ReturnType<typeof orderDeliveryFeeFormSchema>
>;
export type OrderDeliveryFeeFormValues = z.output<
  ReturnType<typeof orderDeliveryFeeFormSchema>
>;
