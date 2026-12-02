import { lazy, Suspense, useMemo, useState } from "react";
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

const LocationsMap = lazy(() =>
  import("./analytics-locations-map").then((module) => ({
    default: module.AnalyticsLocationsMap,
  })),
);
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
  const [view, setView] = useState<"list" | "map">("list");
  const [selected, setSelected] = useState<{ search: string; location: AnalyticsLocation } | null>(null);
  const selectedLocation = selected?.search === search ? selected.location : null;
  const selectedId = selectedLocation ? locationId(selectedLocation) : null;
  // The map needs many spots at once, independent of list pagination.
  const mapSearch = useMemo(() => {
    const next = new URLSearchParams(search);
    next.set("page", "1");
    next.set("limit", "100");
    return next.toString();
  }, [search]);
  const mapQuery = useAnalytics("locations", mapSearch, view === "map");
  const mapPoints = useMemo(
    () => {
      const items = mapQuery.data?.items ?? [];
      // The selected list row can be beyond the map's first 100 locations.
      // Keep that already-authorized row visible without another request.
      const visible = selectedLocation && !items.some((item) => locationId(item) === selectedId)
        ? [...items, selectedLocation] : items;
      return visible.flatMap((item) =>
        item.latitudeCenter !== null && item.longitudeCenter !== null
          ? [{ ...item, id: locationId(item), latitudeCenter: item.latitudeCenter, longitudeCenter: item.longitudeCenter }]
          : [],
      );
    },
    [mapQuery.data, selectedLocation, selectedId],
  );
  const columns = useMemo<ColumnDef<AnalyticsLocation>[]>(
    () => [
      {
        id: "location",
        header: t("analytics.location"),
        cell: ({ row }) => (
          <strong translate="no">{row.original.address}</strong>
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
      {
        id: "map",
        header: t("analytics.mapColumn"),
        meta: { align: "end" },
        cell: ({ row }) =>
          row.original.latitudeCenter !== null &&
          row.original.longitudeCenter !== null ? (
            <button
              type="button"
              className="secondary-button compact analytics-show-map"
              data-testid="analytics-show-on-map"
              onClick={() => {
                setSelected({ search, location: row.original });
                setView("map");
              }}
            >
              {t("analytics.showOnMap")}
            </button>
          ) : null,
      },
    ],
    [t, locale, search],
  );
  return (
    <section className="analytics-panel" data-testid="analytics-locations">
      <div className="analytics-sort">
        <p className="analytics-note">{t("analytics.locationNote")}</p>
        <div className="analytics-view-switch" role="group" aria-label={t("analytics.locations")}>
          {(["list", "map"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className="secondary-button compact"
              aria-pressed={view === mode}
              data-testid={`analytics-locations-view-${mode}`}
              onClick={() => {
                if (mode === "list") setSelected(null);
                setView(mode);
              }}
            >
              {t(mode === "list" ? "analytics.viewList" : "analytics.viewMap")}
            </button>
          ))}
        </div>
      </div>
      {view === "map" ? (
        <AnalyticsState
          pending={mapQuery.isPending}
          error={mapQuery.error}
          retry={() => void mapQuery.refetch()}
        >
          {mapPoints.length === 0 ? (
            <p className="analytics-empty">{t("analytics.mapEmpty")}</p>
          ) : (
            <>
              <Suspense fallback={<div className="async-state" role="status">{t("shell.sectionLoading")}</div>}>
                <LocationsMap points={mapPoints} selectedId={selectedId} onSelect={(id) => {
                  const location = mapPoints.find((point) => point.id === id);
                  if (location) setSelected({ search, location });
                }} />
              </Suspense>
              <small className="analytics-note">{t("analytics.mapNote")}</small>
            </>
          )}
        </AnalyticsState>
      ) : (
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
      )}
    </section>
  );
}
