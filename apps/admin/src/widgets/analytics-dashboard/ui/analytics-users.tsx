import { useState } from "react";
import { createPortal } from "react-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAppUsers } from "@/src/entities/analytics";
import { useSession } from "@/src/shared/auth";
import { presentationLocale, useI18n, type MessageKey } from "@/src/shared/i18n";
import {
  activePreset,
  appUsersPeriodSchema,
  ashgabatToday,
  isValidFromDate,
  usersPresetStart,
  type UsersPreset,
} from "../model/app-users-period";
import "./analytics-users.css";

function AppUsersContent({ periodSlot }: { periodSlot: HTMLElement | null }) {
  const { t } = useI18n();
  const today = ashgabatToday();
  const [fromDate, setFromDate] = useState(() => usersPresetStart("month", ashgabatToday()));
  const { register, handleSubmit, reset, watch } = useForm<{ fromDate: string }>({
    resolver: zodResolver(appUsersPeriodSchema(today)),
    mode: "onChange",
    defaultValues: { fromDate },
  });
  const customDate = watch("fromDate");
  const query = useAppUsers(fromDate);
  const data = query.data;
  const preset = activePreset(fromDate, today);
  const presets: [UsersPreset, MessageKey][] = [
    ["month", "appUsers.period1m"],
    ["sixMonths", "appUsers.period6m"],
    ["year", "appUsers.period1y"],
    ["twoYears", "appUsers.period2y"],
  ];
  const number = new Intl.NumberFormat(presentationLocale());
  const metrics = [
    ["registered", "appUsers.registered"],
    ["activeToday", "appUsers.today"],
    ["activeInPeriod", "appUsers.inPeriod"],
  ] as const;
  const labels = {
    ANDROID: "Android",
    IOS: "iOS",
    UNKNOWN: t("appUsers.unknown"),
  };
  const periodControls = (
      <div className="app-users-period" role="group" aria-label={t("appUsers.periodLabel")} data-testid="app-users-period">
        <div className="app-users-presets">
          {presets.map(([id, key]) => (
            <button
              key={id}
              type="button"
              aria-pressed={preset === id}
              data-testid={`app-users-preset-${id}`}
              onClick={() => {
                const next = usersPresetStart(id, today);
                setFromDate(next);
                reset({ fromDate: next });
              }}
            >
              {t(key)}
            </button>
          ))}
        </div>
        <form
          className="app-users-custom"
          noValidate
          onSubmit={handleSubmit(({ fromDate }) => setFromDate(fromDate))}
        >
          <label>
            <span className="visually-hidden">{t("appUsers.since")}</span>
            <input
              type="date"
              max={today}
              {...register("fromDate")}
              data-testid="app-users-since"
            />
          </label>
          <button type="submit" className="secondary-button" disabled={!isValidFromDate(customDate, today)}>
            {t("appUsers.apply")}
          </button>
        </form>
      </div>
  );
  return (
    <section className="admin-section app-users" data-testid="app-users">
      {periodSlot ? createPortal(periodControls, periodSlot) : periodControls}
      {query.isPending && <p role="status">{t("appUsers.loading")}</p>}
      {query.error && (
        <div className="inline-alert" role="alert">
          {t("appUsers.error")}
        </div>
      )}
      {data && (
        <>
          <p
            className="app-users-updated"
            role="status"
            title={t("appUsers.autoRefresh")}
          >
            {t("appUsers.updated")}{" "}
            <time dateTime={data.asOf} data-testid="app-users-as-of">
              {new Intl.DateTimeFormat(presentationLocale(), {
                timeZone: data.timeZone,
                dateStyle: "medium",
                timeStyle: "medium",
                hour12: false,
              }).format(new Date(data.asOf))}
            </time>
          </p>
          <div className="app-users-metrics">
            {metrics.map(([key, title]) => (
              <article
                key={key}
                className={`app-users-metric${key === "registered" ? " is-total" : ""}`}
                title={t(
                  key === "registered"
                    ? "appUsers.registeredHint"
                    : "appUsers.activityHint",
                )}
              >
                <h3>
                  {key === "activeInPeriod"
                    ? t("appUsers.inPeriodSince", { date: fromDate })
                    : t(title)}
                </h3>
                <strong data-testid={`app-users-${key}`}>
                  {number.format(data.totals[key] ?? 0)}
                </strong>
              </article>
            ))}
          </div>
          <section className="app-users-platforms">
            <div className="app-users-table-scroll">
              <table className="app-users-table">
                <caption className="sr-only">{t("appUsers.platforms")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("appUsers.platform")}</th>
                    {metrics.map(([key, title]) => (
                      <th scope="col" key={key}>
                        {key === "activeInPeriod"
                          ? t("appUsers.inPeriodSince", { date: fromDate })
                          : t(title)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.platforms.map((row) => (
                    <tr
                      key={row.platform}
                      data-testid={`app-users-platform-${row.platform}`}
                    >
                      <th
                        scope="row"
                        title={t(
                          row.platform === "UNKNOWN"
                            ? "appUsers.coverageHint"
                            : "appUsers.platformHint",
                        )}
                      >
                        <span
                          className={`app-users-dot is-${row.platform.toLowerCase()}`}
                        />
                        {labels[row.platform]}
                      </th>
                      {metrics.map(([key]) => (
                        <td
                          key={key}
                          data-testid={`app-users-${row.platform}-${key}`}
                        >
                          {number.format(row[key] ?? 0)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  );
}

export function AnalyticsUsers({ periodSlot = null }: { periodSlot?: HTMLElement | null }) {
  const { session } = useSession();
  const { t } = useI18n();
  if (session?.user.role !== "SUPER_ADMIN")
    return <p role="alert">{t("analytics.noAccess")}</p>;
  return <AppUsersContent periodSlot={periodSlot} />;
}
