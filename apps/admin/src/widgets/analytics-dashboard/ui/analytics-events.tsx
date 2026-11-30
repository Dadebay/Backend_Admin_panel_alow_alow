import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { useAnalytics, type AnalyticsEvent } from "@/src/entities/analytics";
import { presentationLocale, useI18n } from "@/src/shared/i18n";
import {
  analyticsEventFilterSchema,
  analyticsEventTypes,
  type AnalyticsEventFilterValues,
} from "../model/analytics-filters";
import { eventLabelKeys, instant, number } from "../model/presentation";
import { AnalyticsState } from "./analytics-state";
import { AnalyticsTable } from "./analytics-table";

const empty: AnalyticsEvent[] = [];
const rowId = (row: AnalyticsEvent) => row.id;

function EventDetails({ event }: { event: AnalyticsEvent }) {
  const { t } = useI18n(),
    locale = presentationLocale();
  const pairs = [
    [t("analytics.received"), instant(event.receivedAt, locale)],
    [t("analytics.userId"), event.userId],
    [t("analytics.installationId"), event.installationId],
    [t("analytics.sessionId"), event.sessionId],
    [t("analytics.eventId"), event.eventId],
    [t("analytics.productId"), event.productId],
    [t("analytics.version"), `${event.platform} ${event.appVersion}`],
    [t("analytics.language"), event.locale],
    [t("analytics.searchQuery"), event.searchQuery],
    [
      t("analytics.results"),
      event.resultCount === null ? null : number(event.resultCount, locale),
    ],
    [
      t("analytics.quantity"),
      event.quantity === null ? null : number(event.quantity, locale),
    ],
    [t("analytics.error"), event.errorCode],
  ];
  return (
    <details className="analytics-event-details">
      <summary>{t("analytics.details")}</summary>
      <dl>
        {pairs
          .filter(([, value]) => value !== null)
          .map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd translate="no">{value}</dd>
            </div>
          ))}
      </dl>
    </details>
  );
}

export function AnalyticsEvents({
  rangeSearch,
  params,
  update,
}: {
  rangeSearch: string;
  params: URLSearchParams;
  update: (values: Record<string, string | null>) => void;
}) {
  const { t } = useI18n(),
    locale = presentationLocale();
  const values = {
    userId: params.get("userId") ?? "",
    installationId: params.get("installationId") ?? "",
    productId: params.get("productId") ?? "",
    type: params.get("type") ?? "",
  };
  const parsed = analyticsEventFilterSchema.safeParse(values);
  const form = useForm<AnalyticsEventFilterValues>({
    resolver: zodResolver(analyticsEventFilterSchema),
    values,
  });
  const search = new URLSearchParams(rangeSearch);
  const cursor = params.get("cursor");
  if (cursor) search.set("cursor", cursor);
  if (parsed.success)
    for (const [key, value] of Object.entries(parsed.data))
      if (value) search.set(key, value);
  search.set("limit", "50");
  const query = useAnalytics("events", search.toString(), parsed.success);
  const reset = () => {
    form.reset({ userId: "", installationId: "", productId: "", type: "" });
    update({
      userId: null,
      installationId: null,
      productId: null,
      type: null,
      cursor: null,
    });
  };
  const columns = useMemo<ColumnDef<AnalyticsEvent>[]>(
    () => [
      {
        accessorKey: "occurredAt",
        header: t("analytics.time"),
        cell: ({ row }) => (
          <time dateTime={row.original.occurredAt}>
            {instant(row.original.occurredAt, locale)}
          </time>
        ),
      },
      {
        accessorKey: "type",
        header: t("analytics.action"),
        cell: ({ row }) => (
          <strong>{t(eventLabelKeys[row.original.type])}</strong>
        ),
      },
      {
        id: "context",
        header: t("analytics.context"),
        cell: ({ row: { original: e } }) => (
          <div translate="no">
            {e.productName ??
              e.categoryName ??
              e.cafeName ??
              e.searchQuery ??
              e.screen ??
              "—"}
            {e.variantName && (
              <small className="analytics-secondary">{e.variantName}</small>
            )}
          </div>
        ),
      },
      {
        id: "visitor",
        header: t("analytics.visitor"),
        cell: ({ row }) =>
          row.original.userId ? (
            <span title={row.original.userId}>
              {t("analytics.account")} {row.original.userId.slice(0, 8)}
              <small className="analytics-secondary">
                {row.original.actorRole && t(`role.${row.original.actorRole}`)}
              </small>
            </span>
          ) : (
            t("analytics.guest")
          ),
      },
      {
        id: "details",
        header: t("analytics.details"),
        cell: ({ row }) => <EventDetails event={row.original} />,
      },
    ],
    [t, locale],
  );
  return (
    <section className="analytics-panel" data-testid="analytics-events">
      <p className="analytics-note">{t("analytics.timelineNote")}</p>
      <form
        className="analytics-event-filters"
        onSubmit={form.handleSubmit((data) =>
          update({ ...data, cursor: null }),
        )}
        noValidate
      >
        {(["userId", "installationId", "productId"] as const).map((key) => (
          <label key={key}>
            {t(`analytics.${key}`)}
            <input
              {...form.register(key)}
              data-testid={`analytics-filter-${key}`}
              autoComplete="off"
              spellCheck={false}
              placeholder="UUID"
              aria-invalid={Boolean(form.formState.errors[key])}
            />
            {form.formState.errors[key] && (
              <small role="alert">{t("analytics.invalidId")}</small>
            )}
          </label>
        ))}
        <label>
          {t("analytics.action")}
          <select
            {...form.register("type")}
            data-testid="analytics-filter-type"
          >
            <option value="">{t("analytics.allEvents")}</option>
            {analyticsEventTypes.map((type) => (
              <option key={type} value={type}>
                {t(eventLabelKeys[type])}
              </option>
            ))}
          </select>
        </label>
        <div className="analytics-filter-actions">
          <button type="submit" className="primary-button">
            {t("analytics.filter")}
          </button>
          <button type="button" className="secondary-button" onClick={reset}>
            {t("analytics.reset")}
          </button>
        </div>
      </form>
      {!parsed.success ? (
        <p role="alert">{t("analytics.invalidId")}</p>
      ) : (
        <AnalyticsState
          pending={query.isPending}
          error={query.error}
          retry={() => void query.refetch()}
        >
          <AnalyticsTable
            columns={columns}
            data={query.data?.items ?? empty}
            rowId={rowId}
            label={t("analytics.events")}
          />
          <div className="analytics-pagination">
            <span>{t("analytics.timeZone")}</span>
            <div>
              <button
                type="button"
                className="secondary-button compact"
                disabled={!cursor || query.isFetching}
                onClick={() => update({ cursor: null })}
              >
                {t("analytics.first")}
              </button>
              <button
                type="button"
                className="secondary-button compact"
                disabled={!query.data?.nextCursor || query.isFetching}
                onClick={() => update({ cursor: query.data!.nextCursor })}
                data-testid="analytics-events-next"
              >
                {t("analytics.next")}
              </button>
            </div>
          </div>
        </AnalyticsState>
      )}
    </section>
  );
}
