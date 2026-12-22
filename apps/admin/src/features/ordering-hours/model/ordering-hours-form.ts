import { z } from "zod";

export const orderingHoursFormSchema = z
  .object({
    enabled: z.boolean(),
    opensAt: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Введите время открытия"),
    closesAt: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Введите время закрытия"),
    version: z.number().int().min(0),
  })
  .refine((value) => !value.enabled || value.opensAt !== value.closesAt, {
    path: ["closesAt"],
    message: "Время открытия и закрытия должны различаться",
  });
