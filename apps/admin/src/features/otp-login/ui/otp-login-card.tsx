import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useSession } from "@/src/shared/auth";
import { useI18n } from "@/src/shared/i18n";
import {
  FormFieldError,
  PHONE_PREFIX,
  PhoneNumberInput,
} from "@/src/shared/forms";
import {
  otpRequestSchema,
  otpVerifySchema,
  type OtpLoginFormValues,
} from "../model/otp-login-form";
import { PhoneIcon } from "./otp-login-icons";

export function OtpLoginCard({
  title,
  description,
}: {
  title?: string;
  description?: string;
}) {
  const { translateMessage: i18nText } = useI18n();
  const { requestOtp, verifyOtp } = useSession();
  const { t, translateMessage } = useI18n();
  const [codeRequested, setCodeRequested] = useState(false);
  const [apiError, setApiError] = useState("");
  const [devCode, setDevCode] = useState("");
  const [localNumber, setLocalNumber] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    trigger,
    setError,
    formState: { errors },
  } = useForm<OtpLoginFormValues>({
    resolver: zodResolver(otpRequestSchema),
    mode: "onBlur",
    defaultValues: { phone: "", code: "" },
  });

  function handleLocalNumberChange(digits: string) {
    setLocalNumber(digits);
    setValue("phone", `${PHONE_PREFIX}${digits}`, { shouldDirty: true });
  }
  const otpRequest = useMutation({ mutationFn: requestOtp });
  const otpVerify = useMutation({
    mutationFn: ({ phone, code }: { phone: string; code: string }) =>
      verifyOtp(phone, code),
  });
  const pending = otpRequest.isPending || otpVerify.isPending;

  async function submit(values: OtpLoginFormValues) {
    setApiError("");
    try {
      if (!codeRequested) {
        const response = await otpRequest.mutateAsync(values.phone);
        setCodeRequested(true);
        setDevCode(response.devCode ?? "");
      } else {
        const verified = otpVerifySchema.safeParse(values);
        if (!verified.success) {
          setError("code", {
            message:
              translateMessage(verified.error.issues[0]?.message ?? "") ||
              t("login.enterCode"),
          });
          return;
        }
        await otpVerify.mutateAsync(verified.data);
      }
    } catch (reason) {
      setApiError(
        reason instanceof Error ? reason.message : t("login.failed"),
      );
    }
  }

  return (
    <form
      className="otp-card"
      data-testid="otp-login-form"
      noValidate
      onSubmit={handleSubmit(submit)}
    >
      <div>
        <strong>{title ?? t("login.phoneTitle")}</strong>
        <p>{description ?? t("login.phoneDescription")}</p>
      </div>
      <label>
        <span>{t("login.phone")}</span>
        <PhoneNumberInput
          testId="otp-login-phone"
          value={localNumber}
          onChange={handleLocalNumberChange}
          onBlur={() => void trigger("phone")}
          readOnly={codeRequested || pending}
          icon={<PhoneIcon />}
        />
        <FormFieldError message={i18nText(errors.phone?.message)} />
      </label>
      {codeRequested && (
        <label>
          <span>{t("login.code")}</span>
          <input
            data-testid="otp-login-code"
            {...register("code", {
              onChange(event) {
                event.target.value = String(event.target.value).replace(
                  /\D/g,
                  "",
                );
              },
            })}
            aria-invalid={Boolean(errors.code)}
            inputMode="numeric"
            maxLength={6}
            placeholder={t("login.codePlaceholder")}
            autoComplete="one-time-code"
          />
          <FormFieldError message={i18nText(errors.code?.message)} />
        </label>
      )}
      {devCode && (
        <p className="otp-dev-code">
          {t("login.devCode")} <strong>{devCode}</strong>
        </p>
      )}
      {apiError && <p className="form-error">{i18nText(apiError)}</p>}
      <button
        className="primary-button"
        data-testid="otp-login-submit"
        type="submit"
        disabled={pending}
      >
        {pending
          ? t("login.wait")
          : codeRequested
            ? t("login.confirm")
            : t("login.getCode")}
      </button>
      {codeRequested && (
        <button
          className="text-button"
          data-testid="otp-login-change-phone"
          type="button"
          onClick={() => {
            setCodeRequested(false);
            setDevCode("");
            setApiError("");
            setLocalNumber("");
            reset();
          }}
          disabled={pending}
        >
          {t("login.changeNumber")}
        </button>
      )}
    </form>
  );
}
