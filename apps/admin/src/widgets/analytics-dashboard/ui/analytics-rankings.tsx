import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  useAnalytics,
  type AnalyticsProduct,
  type AnalyticsLocation,
  type AnalyticsProductSort,
} from "@/src/entities/analytics";
import { presentationLocale, useI18n } from "@/src/shared/i18n";
import { analyticsSorts } from "../model/analytics-filters";
import { money, number } from "../model/presentation";
import { AnalyticsPagination, AnalyticsTable } from "./analytics-table";
import { AnalyticsState } from "./analytics-state";

const noProducts: AnalyticsProduct[] = [],
  noLocations: AnalyticsLocation[] = [];
const productId = (row: AnalyticsProduct) => row.productId;
const locationId = (row: AnalyticsLocation) =>
  JSON.stringify([
    row.welayat,
    row.district,
    row.latitudeCenter,
    row.longitudeCenter,
  ]);

export function AnalyticsProducts({
  search,
  page,
  sort,
  onPage,
  onSort,
}: {
  search: string;
  page: number;
  sort: AnalyticsProductSort;
  onPage: (p: number) => void;
  onSort: (sort: AnalyticsProductSort) => void;
}) {
  const { t } = useI18n(),
    locale = presentationLocale();
  const query = useAnalytics("products", search);
  const columns = useMemo<ColumnDef<AnalyticsProduct>[]>(
    () => [
      {
        accessorKey: "name",
        header: t("analytics.product"),
        cell: ({ row }) => <strong translate="no">{row.original.name}</strong>,
      },
      ...(
        [
          "taps",
          "views",
          "cartAdds",
          "favoriteAdds",
          "orders",
          "quantity",
        ] as const
      ).map(
        (key): ColumnDef<AnalyticsProduct> => ({
          accessorKey: key,
          header: t(`analytics.${key}`),
          meta: { align: "end" },
          cell: ({ row }) => number(row.original[key], locale),
        }),
      ),
      {
        accessorKey: "orderedLineAmount",
        header: t("analytics.lineAmount"),
        meta: { align: "end" },
        cell: ({ row }) => money(row.original.orderedLineAmount, locale),
      },
    ],
    [t, locale],
  );
  return (
    <section className="analytics-panel" data-testid="analytics-products">
      <div className="analytics-sort">
        <span>{t("analytics.rankBy")}</span>
        <div role="group" aria-label={t("analytics.rankBy")}>
          {analyticsSorts.map((value) => (
            <button
              className="secondary-button compact"
              type="button"
              key={value}
              aria-pressed={sort === value}
              onClick={() => onSort(value)}
              data-testid={`analytics-sort-${value}`}
            >
              {t(`analytics.${value}`)}
            </button>
          ))}
        </div>
      </div>
      <p className="analytics-note">{t("analytics.productsNote")}</p>
      <AnalyticsState
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      >
        <AnalyticsTable
          columns={columns}
          data={query.data?.items ?? noProducts}
          rowId={productId}
          label={t("analytics.products")}
        />
        <AnalyticsPagination
          page={page}
          hasMore={query.data?.hasMore ?? false}
          pending={query.isFetching}
          onPage={onPage}
        />
      </AnalyticsState>
    </section>
  );
}

export function AnalyticsLocations({
  search,
  page,
  onPage,
}: {
  search: string;
  page: number;
  onPage: (p: number) => void;
}) {
  const { t } = useI18n(),
    locale = presentationLocale();
  const query = useAnalytics("locations", search);
  const columns = useMemo<ColumnDef<AnalyticsLocation>[]>(
    () => [
      {
        id: "district",
        header: t("analytics.district"),
        cell: ({ row }) => (
          <div>
            <strong translate="no">
              {row.original.district ?? t("analytics.areaUnknown")}
            </strong>
            {row.original.welayat && (
              <small className="analytics-secondary" translate="no">
                {row.original.welayat}
              </small>
            )}
          </div>
        ),
      },
      {
        id: "location",
        header: t("analytics.location"),
        cell: ({ row }) =>
          row.original.latitudeCenter !== null &&
          row.original.longitudeCenter !== null ? (
            <span dir="ltr">
              {row.original.latitudeCenter.toFixed(3)},{" "}
              {row.original.longitudeCenter.toFixed(3)}
            </span>
          ) : (
            t("analytics.noCoordinates")
          ),
      },
      {
        accessorKey: "orders",
        header: t("analytics.orders"),
        meta: { align: "end" },
        cell: ({ row }) => number(row.original.orders, locale),
      },
      {
        accessorKey: "customers",
        header: t("analytics.customers"),
        meta: { align: "end" },
        cell: ({ row }) => number(row.original.customers, locale),
      },
      {
        accessorKey: "orderedFoodAmount",
        header: t("analytics.food"),
        meta: { align: "end" },
        cell: ({ row }) => money(row.original.orderedFoodAmount, locale),
      },
      {
        accessorKey: "orderedDeliveryAmount",
        header: t("analytics.delivery"),
        meta: { align: "end" },
        cell: ({ row }) => money(row.original.orderedDeliveryAmount, locale),
      },
    ],
    [t, locale],
  );
  return (
    <section className="analytics-panel" data-testid="analytics-locations">
      <p className="analytics-note">{t("analytics.locationNote")}</p>
      <AnalyticsState
        pending={query.isPending}
        error={query.error}
        retry={() => void query.refetch()}
      >
        <AnalyticsTable
          columns={columns}
          data={query.data?.items ?? noLocations}
          rowId={locationId}
          label={t("analytics.locations")}
        />
        <AnalyticsPagination
          page={page}
          hasMore={query.data?.hasMore ?? false}
          pending={query.isFetching}
          onPage={onPage}
        />
      </AnalyticsState>
    </section>
  );
}
