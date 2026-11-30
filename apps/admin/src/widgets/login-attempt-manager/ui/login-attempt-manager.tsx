import { useI18n } from "@/src/shared/i18n";
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  useLoginAttempts,
  useCustomerCounts,
  type LoginAttempt,
  type LoginAttemptFilters,
  type LoginAttemptPlatform,
  type LoginAttemptStatus,
} from "@/src/entities/login-attempt";
import { useSession } from "@/src/shared/auth";
import { AsyncPanel, DataTable } from "@/src/shared/ui";
import {
  formatAshgabatDateTime,
  ashgabatDateTimeInput,
  ashgabatInputToIso,
} from "../model/journal-date";

const statuses: LoginAttemptStatus[] = [
  "REQUESTED",
  "VERIFIED",
  "FAILED",
  "EXPIRED",
];

const statusLabels: Record<LoginAttemptStatus, string> = {
  REQUESTED: "Запрошен",
  VERIFIED: "Подтверждён",
  FAILED: "Неверный код",
  EXPIRED: "Истёк",
};

const platforms: LoginAttemptPlatform[] = ["ANDROID", "IOS"];

export function LoginAttemptManager() {
  const { session } = useSession();
  const canViewOtp = session?.user.role === "SUPER_ADMIN";
  const { translateMessage: i18nText } = useI18n();
  const [filters, setFilters] = useState<LoginAttemptFilters>({
    page: 1,
    limit: 25,
  });
  const [visible, setVisible] = useState(
    () => document.visibilityState === "visible",
  );
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const updateVisibility = () =>
      setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", updateVisibility);
    return () =>
      document.removeEventListener("visibilitychange", updateVisibility);
  }, []);
  const attempts = useLoginAttempts(filters, visible);
  const customers = useCustomerCounts();
  const data = attempts.data;
  useEffect(() => {
    const now = Date.now();
    const expiries = (data?.items ?? [])
      .map((item) => (item.otpExpiresAt ? Date.parse(item.otpExpiresAt) : 0))
      .filter((expiry) => expiry > now);
    if (!expiries.length) return;
    const timer = window.setTimeout(
      () => setClock(Date.now()),
      Math.min(...expiries) - now + 1,
    );
    return () => window.clearTimeout(timer);
  }, [data, clock]);
  const columns = useMemo<ColumnDef<LoginAttempt, unknown>[]>(
    () => [
      {
        id: "phone",
        header: i18nText("Телефон"),
        cell: ({ row }) => {
          const { phone, user, deviceName, platform, installationId } =
            row.original;
          const name = user
            ? [user.firstName, user.lastName].filter(Boolean).join(" ")
            : "";
          return (
            <div className="primary-cell login-attempt-person">
              <a href={`tel:${phone}`} translate="no">
                {phone.replace(/^(\+993)(\d{8})$/, "$1 $2")}
              </a>
              {name && <small translate="no">{name}</small>}
              {(deviceName || platform || installationId) && (
                <small
                  className="login-attempt-device"
                  title={deviceName ?? undefined}
                >
                  {[deviceName, platform].filter(Boolean).join(" · ")}
                  {installationId && (
                    <button
                      type="button"
                      className="text-button mono"
                      title={i18nText("Скопировать installation ID: {p0}", {
                        p0: installationId,
                      })}
                      onClick={() =>
                        void navigator.clipboard?.writeText(installationId)
                      }
                    >
                      ID
                    </button>
                  )}
                </small>
              )}
            </div>
          );
        },
      },
      ...(canViewOtp
        ? [
            {
              id: "otp",
              header: i18nText("OTP-код"),
              cell: ({ row }: { row: { original: LoginAttempt } }) => {
                const active =
                  visible &&
                  (row.original.status === "REQUESTED" ||
                    row.original.status === "FAILED") &&
                  Boolean(row.original.otpExpiresAt) &&
                  Date.parse(row.original.otpExpiresAt!) >
                    Math.max(clock, Date.now());
                const code = active ? row.original.otpCode : null;
                return (
                  <code
                    className={`login-otp-code${code ? " is-visible" : ""}`}
                    data-testid={`login-otp-code-${row.original.id}`}
                    title={
                      code && row.original.otpExpiresAt
                        ? i18nText("Действует до {p0}", {
                            p0: formatAshgabatDateTime(
                              row.original.otpExpiresAt!,
                            ),
                          })
                        : i18nText("Код недоступен")
                    }
                    translate="no"
                  >
                    {code ?? "—"}
                  </code>
                );
              },
            },
          ]
        : []),
      {
        id: "status",
        header: i18nText("Статус"),
        cell: ({ row }) => (
          <span
            className={`login-attempt-status ${row.original.status.toLowerCase()}`}
          >
            {i18nText(statusLabels[row.original.status])}
          </span>
        ),
      },
      {
        id: "created",
        header: i18nText("Создано"),
        cell: ({ row }) => (
          <time
            className="login-attempt-created"
            dateTime={row.original.createdAt}
            title="Aşgabat · UTC+5"
          >
            {formatAshgabatDateTime(row.original.createdAt)}
          </time>
        ),
      },
    ],
    [i18nText, canViewOtp, visible, clock],
  );

  function update(next: Partial<LoginAttemptFilters>) {
    setFilters((current) => ({
      ...current,
      ...next,
      page: next.page ?? 1,
    }));
  }

  function resetFilters() {
    setFilters({ page: 1, limit: filters.limit });
  }

  const summary = data?.summary;
  const hasActiveFilters = Boolean(
    filters.phone ||
    filters.status ||
    filters.platform ||
    filters.from ||
    filters.to,
  );

  return (
    <section
      className="admin-section login-attempt-manager"
      data-testid="login-attempt-manager"
    >
      <header className="section-head" data-testid="login-attempt-header">
        <div>
          <h1>{i18nText("Попытки входа")}</h1>
          <p>
            {canViewOtp
              ? i18nText(
                  "Активные OTP отображаются автоматически до истечения срока.",
                )
              : i18nText("История запросов и результатов входа.")}
          </p>
        </div>
      </header>

      <div
        className="login-attempt-summary login-attempt-metrics"
        data-testid="login-attempt-metrics"
      >
        <div
          className="login-attempt-metric-group"
          data-testid="customer-counts"
        >
          <div className="stat-card">
            <span title={i18nText("Зарегистрированные клиенты")}>
              {i18nText("Зарегистрированные клиенты")}
            </span>
            <strong>{customers.data?.registered ?? "—"}</strong>
          </div>
          <div className="stat-card">
            <span title={i18nText("Созданы оператором, без входа")}>
              {i18nText("Созданы оператором, без входа")}
            </span>
            <strong>{customers.data?.assistedOnly ?? "—"}</strong>
          </div>
        </div>

        <div
          className="login-attempt-metric-group"
          data-testid="login-attempt-summary"
        >
          <div className="stat-card stat-card--total">
            <span title={i18nText("Всего попыток")}>
              {i18nText("Всего попыток")}
            </span>
            <strong>{summary?.total ?? 0}</strong>
          </div>
          <div className="stat-card stat-card--verified">
            <span title={i18nText("Успешные входы")}>
              {i18nText("Успешные входы")}
            </span>
            <strong>{summary?.verified ?? 0}</strong>
          </div>
          <div className="stat-card stat-card--failed">
            <span title={i18nText("Неуспешные")}>{i18nText("Неуспешные")}</span>
            <strong>{summary?.failed ?? 0}</strong>
          </div>
          <div className="stat-card stat-card--pending">
            <span title={i18nText("Ожидают / истекли")}>
              {i18nText("Ожидают / истекли")}
            </span>
            <strong>{summary?.requestedOrExpired ?? 0}</strong>
          </div>
        </div>
      </div>
      {customers.isError && (
        <p role="alert">
          {i18nText("Не удалось загрузить количество клиентов.")}{" "}
          <button type="button" onClick={() => void customers.refetch()}>
            {i18nText("Повторить")}
          </button>
        </p>
      )}

      <section
        className="toolbar login-attempt-filters"
        data-testid="login-attempt-filters"
        aria-label={i18nText("Фильтры журнала входов")}
      >
        <div className="toolbar-heading">
          <span className="login-timezone">Aşgabat · UTC+5</span>
          <strong>{i18nText("Фильтры")}</strong>
          <button
            className="secondary-button compact"
            data-testid="login-attempt-reset"
            disabled={!hasActiveFilters}
            type="button"
            onClick={resetFilters}
          >
            {i18nText("Сбросить")}
          </button>
        </div>
        <div className="login-attempt-filter-grid">
          <label>
            <span>{i18nText("Телефон")}</span>
            <input
              data-testid="login-attempt-phone"
              value={filters.phone ?? ""}
              onChange={(event) => update({ phone: event.target.value })}
              placeholder="+993…"
            />
          </label>
          <label>
            <span>{i18nText("Статус")}</span>
            <select
              data-testid="login-attempt-status"
              value={filters.status ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                update({
                  status: value ? (value as LoginAttemptStatus) : undefined,
                });
              }}
            >
              <option value="">{i18nText("Все")}</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {i18nText(statusLabels[status])}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{i18nText("Платформа")}</span>
            <select
              data-testid="login-attempt-platform"
              value={filters.platform ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                update({
                  platform: value ? (value as LoginAttemptPlatform) : undefined,
                });
              }}
            >
              <option value="">{i18nText("Все")}</option>
              {platforms.map((platform) => (
                <option key={platform} value={platform}>
                  {platform}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{i18nText("Начало периода")}</span>
            <input
              data-testid="login-attempt-from"
              type="datetime-local"
              value={ashgabatDateTimeInput(filters.from)}
              onChange={(event) =>
                update({
                  from: ashgabatInputToIso(event.target.value),
                })
              }
            />
          </label>
          <label>
            <span>{i18nText("Конец периода")}</span>
            <input
              data-testid="login-attempt-to"
              type="datetime-local"
              value={ashgabatDateTimeInput(filters.to)}
              onChange={(event) =>
                update({
                  to: ashgabatInputToIso(event.target.value),
                })
              }
            />
          </label>
        </div>
      </section>

      <article
        className="table-card login-attempt-table"
        data-testid="login-attempt-table-card"
      >
        <div className="card-title">
          <h2>{i18nText("Журнал входов")}</h2>
          <span>{data?.total ?? 0}</span>
        </div>
        <AsyncPanel
          pending={attempts.isPending}
          error={attempts.error}
          onRetry={() => void attempts.refetch()}
        >
          <DataTable
            columns={columns}
            data={data?.items ?? []}
            getRowId={(attempt) => attempt.id}
            empty={i18nText("Попыток входа пока нет")}
            label={i18nText("Попытки входа")}
            minWidth={900}
          />
          <div className="table-pagination">
            <span>
              {i18nText("Всего:")}
              {data?.total ?? 0}
            </span>
            <div>
              <button
                className="secondary-button compact"
                data-testid="login-attempt-previous-page"
                disabled={filters.page <= 1}
                onClick={() => update({ page: filters.page - 1 })}
              >
                {i18nText("Назад")}
              </button>
              <span>
                {i18nText("Страница")}
                {filters.page}
              </span>
              <button
                className="secondary-button compact"
                data-testid="login-attempt-next-page"
                disabled={!data || filters.page * filters.limit >= data.total}
                onClick={() => update({ page: filters.page + 1 })}
              >
                {i18nText("Далее")}
              </button>
            </div>
          </div>
        </AsyncPanel>
      </article>
    </section>
  );
}
