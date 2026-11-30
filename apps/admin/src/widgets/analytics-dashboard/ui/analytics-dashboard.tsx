import { startTransition, useCallback } from "react";
import { useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/src/shared/auth";
import { useI18n } from "@/src/shared/i18n";
import { analyticsQueryKeys, useAnalytics } from "@/src/entities/analytics";
import {
  analyticsPage,
  analyticsPreset,
  analyticsRangeSchema,
  analyticsSorts,
  analyticsTabs,
  type AnalyticsRangeValues,
} from "../model/analytics-filters";
import { AnalyticsOverviewPanel } from "./analytics-overview";
import { AnalyticsProducts, AnalyticsLocations } from "./analytics-rankings";
import { AnalyticsEvents } from "./analytics-events";
import { AnalyticsState } from "./analytics-state";
import "./analytics-dashboard.css";

function AnalyticsWorkspace() {
  const { t } = useI18n(),
    { session } = useSession();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const defaults = analyticsPreset(30);
  const values: AnalyticsRangeValues = {
    fromDate: params.get("fromDate") ?? defaults.fromDate,
    toDate: params.get("toDate") ?? defaults.toDate,
    source:
      params.get("source") === "STAFF_PHONE" ? "STAFF_PHONE" : "CUSTOMER_APP",
  };
  const parsed = analyticsRangeSchema.safeParse({
    ...values,
    source: params.get("source") ?? values.source,
  });
  const range = parsed.success ? parsed.data : defaults;
  const tab =
    analyticsTabs.find((key) => key === params.get("tab")) ?? "overview";
  const sort =
    analyticsSorts.find((key) => key === params.get("sort")) ?? "taps";
  const page = analyticsPage(params.get("page"));
  const rangeSearch = new URLSearchParams(range).toString();
  const rankedSearch = new URLSearchParams({
    ...range,
    page: String(page),
    limit: "25",
  });
  const productSearch = new URLSearchParams(rankedSearch);
  productSearch.set("sort", sort);
  const update = useCallback(
    (values: Record<string, string | null>) =>
      startTransition(() =>
        setParams(
          (previous) => {
            const next = new URLSearchParams(previous);
            for (const [key, value] of Object.entries(values)) {
              if (value) next.set(key, value);
              else next.delete(key);
            }
            return next;
          },
          { preventScrollReset: true },
        ),
      ),
    [setParams],
  );
  const form = useForm<AnalyticsRangeValues>({
    resolver: zodResolver(analyticsRangeSchema),
    values,
  });
  const overview = useAnalytics(
    "overview",
    rangeSearch,
    parsed.success && tab === "overview",
  );
  const activeKey = [...analyticsQueryKeys.all, session?.user.id, tab];
  const fetching = useIsFetching({ queryKey: activeKey }) > 0;
  return (
    <section
      className="admin-section analytics-dashboard"
      data-testid="analytics-dashboard"
    >
      <header className="section-head" data-testid="analytics-header">
        <div>
          <h2>{t("analytics.title")}</h2>
          <p>{t("analytics.subtitle")}</p>
        </div>
        <div className="header-actions section-header-actions">
          <button
            className="secondary-button"
            type="button"
            disabled={fetching || !parsed.success}
            onClick={() =>
              void queryClient.invalidateQueries({
                queryKey: activeKey,
                refetchType: "active",
              })
            }
            data-testid="analytics-refresh"
          >
            {t("analytics.refresh")}
          </button>
        </div>
      </header>
      <section className="analytics-panel analytics-filter-panel">
        <form
          className="analytics-range"
          onSubmit={form.handleSubmit((data) =>
            update({ ...data, page: null, cursor: null }),
          )}
          noValidate
        >
          <label>
            {t("analytics.from")}
            <input
              type="date"
              {...form.register("fromDate")}
              aria-invalid={Boolean(form.formState.errors.fromDate)}
              data-testid="analytics-from"
            />
          </label>
          <label>
            {t("analytics.to")}
            <input
              type="date"
              {...form.register("toDate")}
              aria-invalid={Boolean(form.formState.errors.toDate)}
              data-testid="analytics-to"
            />
          </label>
          <label>
            {t("analytics.source")}
            <select {...form.register("source")} data-testid="analytics-source">
              <option value="CUSTOMER_APP">{t("analytics.app")}</option>
              <option value="STAFF_PHONE">{t("analytics.phone")}</option>
            </select>
          </label>
          <button
            className="primary-button"
            type="submit"
            data-testid="analytics-apply"
          >
            {t("analytics.apply")}
          </button>
        </form>
        {(!parsed.success || Object.keys(form.formState.errors).length > 0) && (
          <p className="form-field-error" role="alert">
            {t("analytics.invalidRange")}
          </p>
        )}
        <div className="analytics-filter-foot">
          <span className="muted-text">{t("analytics.timeZone")}</span>
          <div className="analytics-presets">
            {(
              [
                [7, "analytics.last7"],
                [30, "analytics.last30"],
                [365, "analytics.lastYear"],
                [730, "analytics.last2Years"],
              ] as const
            ).map(([days, key]) => {
              const preset = analyticsPreset(days);
              return (
                <button
                  key={days}
                  type="button"
                  className="secondary-button compact"
                  aria-pressed={
                    preset.fromDate === range.fromDate &&
                    preset.toDate === range.toDate
                  }
                  onClick={() =>
                    update({
                      ...preset,
                      source: range.source,
                      page: null,
                      cursor: null,
                    })
                  }
                >
                  {t(key)}
                </button>
              );
            })}
          </div>
        </div>
      </section>
      <nav className="analytics-tabs" aria-label={t("analytics.title")}>
        {analyticsTabs.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => update({ tab: value, page: null, cursor: null })}
            data-testid={`analytics-tab-${value}`}
          >
            {t(`analytics.${value}`)}
          </button>
        ))}
      </nav>
      {parsed.success && (
        <div className="analytics-content">
          {tab === "overview" && (
            <AnalyticsState
              pending={overview.isPending}
              error={overview.error}
              retry={() => void overview.refetch()}
            >
              {overview.data && (
                <AnalyticsOverviewPanel
                  data={overview.data}
                  fromDate={range.fromDate}
                  toDate={range.toDate}
                />
              )}
            </AnalyticsState>
          )}
          {tab === "products" && (
            <AnalyticsProducts
              search={productSearch.toString()}
              page={page}
              sort={sort}
              onPage={(value) => update({ page: String(value) })}
              onSort={(value) => update({ sort: value, page: null })}
            />
          )}
          {tab === "locations" && (
            <AnalyticsLocations
              search={rankedSearch.toString()}
              page={page}
              onPage={(value) => update({ page: String(value) })}
            />
          )}
          {tab === "events" && (
            <AnalyticsEvents
              rangeSearch={rangeSearch}
              params={params}
              update={update}
            />
          )}
        </div>
      )}
    </section>
  );
}

export function AnalyticsDashboard() {
  const { session } = useSession(),
    { t } = useI18n();
  // An expanded page grant must never mount queries or expose cached owner data.
  if (session?.user.role !== "SUPER_ADMIN")
    return (
      <div className="async-state" role="alert">
        {t("analytics.noAccess")}
      </div>
    );
  return <AnalyticsWorkspace />;
}
