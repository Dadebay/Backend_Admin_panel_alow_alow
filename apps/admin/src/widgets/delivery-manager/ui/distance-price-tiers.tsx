import { useState } from "react";
import {
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetValue,
} from "react-hook-form";
import { FormFieldError } from "@/src/shared/forms";
import { useI18n } from "@/src/shared/i18n";
import { EditIcon, TrashIcon } from "@/src/shared/ui";
import { parseDecimal } from "../model/distance-fee";
import type {
  DeliverySettingsFormInput,
  DeliverySettingsFormValues,
} from "../model/delivery-form";

type Props = {
  control: Control<
    DeliverySettingsFormInput,
    unknown,
    DeliverySettingsFormValues
  >;
  register: UseFormRegister<DeliverySettingsFormInput>;
  errors: FieldErrors<DeliverySettingsFormInput>;
  pending: boolean;
  onEdit: (index: number) => void;
  setValue: UseFormSetValue<DeliverySettingsFormInput>;
};

export function DistancePriceTiers({
  control,
  register,
  errors,
  pending,
  onEdit,
  setValue,
}: Props) {
  const { translateMessage: i18nText } = useI18n();
  const { t } = useI18n();
  // Tiers whose night price was deliberately set apart from the day price.
  const [split, setSplit] = useState<ReadonlySet<string>>(new Set());
  const watched = useWatch({ control, name: "distancePriceTiers" });
  const { fields, append, remove } = useFieldArray({
    control,
    name: "distancePriceTiers",
  });
  return (
    <section
      className="delivery-distance-tiers"
      data-testid="delivery-distance-tiers"
      aria-labelledby="delivery-distance-tiers-heading"
    >
      <div>
        <h3 id="delivery-distance-tiers-heading">
          {t("d.tiersTitle")}
        </h3>
        <p>{t("d.tiersIntro")}</p>
        <p className="delivery-help">{t("d.tiersExample")}</p>
        <p className="delivery-help">{t("d.tiersNote")}</p>
      </div>
      {fields.length === 0 && (
        <p data-testid="delivery-distance-tiers-empty">
          {t("d.tiersEmpty")}
        </p>
      )}
      {fields.map((field, index) => {
        const day = watched?.[index]?.dayPricePerKilometer;
        const night = watched?.[index]?.nightPricePerKilometer;
        const samePrice =
          String(day ?? "").trim().replace(",", ".") ===
          String(night ?? "").trim().replace(",", ".");
        const merged = samePrice && !split.has(field.id);
        const dayName = `distancePriceTiers.${index}.dayPricePerKilometer` as const;
        const nightName = `distancePriceTiers.${index}.nightPricePerKilometer` as const;
        return (
        <fieldset
          key={field.id}
          className="delivery-distance-tier"
          data-testid={`delivery-distance-tier-${field.id}`}
          disabled={pending}
        >
          <legend>{t("d.tierN", { n: index + 1 })}</legend>
          <p className="delivery-tier-summary" data-testid="delivery-tier-summary">
            {tierSummary(watched?.[index], t, merged)}
          </p>
          <div
            className={`form-grid delivery-distance-tier-grid${merged ? " is-merged" : ""}`}
          >
            <label>
              <span>{t("d.afterKm")}</span>
              <input
                {...register(`distancePriceTiers.${index}.afterKilometers`)}
                data-testid="delivery-tier-after-km"
                inputMode="decimal"
                placeholder="5"
                aria-invalid={Boolean(
                  errors.distancePriceTiers?.[index]?.afterKilometers,
                )}
              />
              <FormFieldError
                message={
                  i18nText(errors.distancePriceTiers?.[index]?.afterKilometers?.message)
                }
              />
            </label>
            <label>
              <span>{merged ? t("d.tierPrice") : t("d.tierDay")}</span>
              <input
                {...register(dayName, {
                  onChange: merged
                    ? (event) =>
                        setValue(nightName, event.target.value, {
                          shouldDirty: true,
                          shouldValidate: false,
                        })
                    : undefined,
                })}
                data-testid="delivery-tier-day-price"
                inputMode="decimal"
                placeholder="4"
                aria-invalid={Boolean(
                  errors.distancePriceTiers?.[index]?.dayPricePerKilometer,
                )}
              />
              <FormFieldError
                message={
                  i18nText(errors.distancePriceTiers?.[index]?.dayPricePerKilometer
                    ?.message)
                }
              />
            </label>
            {!merged && (
            <label>
              <span>{t("d.tierNight")}</span>
              <input
                {...register(
                  `distancePriceTiers.${index}.nightPricePerKilometer`,
                )}
                data-testid="delivery-tier-night-price"
                inputMode="decimal"
                placeholder="4"
                aria-invalid={Boolean(
                  errors.distancePriceTiers?.[index]?.nightPricePerKilometer,
                )}
              />
              <FormFieldError
                message={
                  i18nText(errors.distancePriceTiers?.[index]?.nightPricePerKilometer
                    ?.message)
                }
              />
            </label>
            )}
            <div className="delivery-tier-icons">
              <button
                type="button"
                className="secondary-button row-icon-button"
                data-testid="delivery-tier-edit"
                aria-label={t("d.tierEditN", { n: index + 1 })}
                title={t("d.tierEdit")}
                onClick={() => onEdit(index)}
              >
                <EditIcon />
              </button>
              <button
                type="button"
                className="secondary-button row-icon-button danger-button"
                data-testid="delivery-tier-remove"
                aria-label={t("d.tierRemoveN", { n: index + 1 })}
                title={t("d.tierRemove")}
                onClick={() => remove(index)}
              >
                <TrashIcon />
              </button>
            </div>
          </div>
          <div className="delivery-tier-actions">
            <button
              type="button"
              className="text-button compact"
              data-testid="delivery-tier-night-toggle"
              onClick={() => {
                if (merged) {
                  setSplit((current) => new Set(current).add(field.id));
                } else {
                  setSplit((current) => {
                    const next = new Set(current);
                    next.delete(field.id);
                    return next;
                  });
                  setValue(nightName, String(day ?? ""), { shouldDirty: true });
                }
              }}
            >
              {merged ? t("d.tierSplit") : t("d.tierMerge")}
            </button>
          </div>
        </fieldset>
        );
      })}
      <FormFieldError
        message={
          i18nText(errors.distancePriceTiers?.root?.message ??
          errors.distancePriceTiers?.message)
        }
      />
      <button
        type="button"
        className="secondary-button"
        data-testid="delivery-tier-add"
        disabled={pending || fields.length >= 20}
        onClick={() =>
          append({
            afterKilometers: "",
            dayPricePerKilometer: "",
            nightPricePerKilometer: "",
          })
        }
      >
        {t("d.tierAdd")}
      </button>
      <p className="delivery-pricing-hint">
        {t("d.tiersSaveHint")}
      </p>
    </section>
  );
}

function tierSummary(
  tier:
    | {
        afterKilometers?: unknown;
        dayPricePerKilometer?: unknown;
        nightPricePerKilometer?: unknown;
      }
    | undefined,
  t: ReturnType<typeof useI18n>["t"],
  merged: boolean,
) {
  const after = parseDecimal(tier?.afterKilometers);
  const day = parseDecimal(tier?.dayPricePerKilometer);
  const night = parseDecimal(tier?.nightPricePerKilometer);
  if (after === null || day === null || night === null) return "…";
  if (merged) return t("d.tierSummaryOne", { km: after, price: day.toFixed(2) });
  return t("d.tierSummary", {
    km: after,
    day: day.toFixed(2),
    night: night.toFixed(2),
  });
}
