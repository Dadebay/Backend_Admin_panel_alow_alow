import { z } from "zod";
import { translateUiText as text } from "./text.ts";

/** Custom field messages retain priority; Zod's default English messages are localized. */
export function configureValidationMessages() {
  z.config({
    customError: (issue) => {
      if (issue.code === "too_big") {
        return issue.origin === "string"
          ? text("Не больше {p0} символов", { p0: String(issue.maximum) })
          : text("Максимум: {p0}", { p0: String(issue.maximum) });
      }
      if (issue.code === "too_small") {
        return issue.origin === "string"
          ? text("Не меньше {p0} символов", { p0: String(issue.minimum) })
          : text("Минимум: {p0}", { p0: String(issue.minimum) });
      }
      if (issue.code === "invalid_value")
        return text("Выберите допустимое значение");
      if (issue.code === "invalid_type" && issue.input === undefined)
        return text("Укажите значение");
      return text("Проверьте формат значения");
    },
  });
}
