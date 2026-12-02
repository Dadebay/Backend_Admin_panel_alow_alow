import { useEffect } from "react";
import { divIcon, type LatLngTuple } from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import type { AnalyticsLocation } from "@/src/entities/analytics";
import { MAP_ATTRIBUTION, MAP_TILE_URL } from "@/src/shared/map";
import { presentationLocale, useI18n } from "@/src/shared/i18n";
import { money, number } from "../model/presentation";

const CENTER: LatLngTuple = [37.9601, 58.3261];

type Point = AnalyticsLocation & {
  id: string;
  latitudeCenter: number;
  longitudeCenter: number;
};

function bubbleIcon(orders: number, max: number, selected: boolean) {
  // Area grows with the count; clamp so tiny and huge spots both stay readable.
  const size = Math.round(28 + (Math.sqrt(orders) / Math.sqrt(Math.max(1, max))) * 28);
  return divIcon({
    className: `analytics-bubble${selected ? " is-selected" : ""}`,
    html: `<span>${orders}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function Focus({ points, selected }: { points: Point[]; selected: Point | null }) {
  const map = useMap();
  useEffect(() => {
    const frame = requestAnimationFrame(() => map.invalidateSize({ animate: false }));
    const observer = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    observer.observe(map.getContainer());
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);
  const signature = points.map((p) => p.id).join("|");
  useEffect(() => {
    if (selected) {
      map.setView([selected.latitudeCenter, selected.longitudeCenter], 16, { animate: true });
      return;
    }
    if (!points.length) return;
    map.fitBounds(
      points.map((p) => [p.latitudeCenter, p.longitudeCenter] as LatLngTuple),
      { animate: false, padding: [40, 40], maxZoom: 14 },
    );
    // `signature` keeps a new array identity from refitting a panned map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signature, selected?.id]);
  return null;
}

export function AnalyticsLocationsMap({
  points,
  selectedId,
  onSelect,
}: {
  points: Point[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const locale = presentationLocale();
  const max = Math.max(1, ...points.map((p) => p.orders));
  const selected = points.find((p) => p.id === selectedId) ?? null;
  return (
    <div className="analytics-map" data-testid="analytics-locations-map">
      <MapContainer center={CENTER} zoom={11} scrollWheelZoom keyboard>
        <TileLayer attribution={MAP_ATTRIBUTION} url={MAP_TILE_URL} />
        <Focus points={points} selected={selected} />
        {points.map((point) => (
          <Marker
            key={point.id}
            icon={bubbleIcon(point.orders, max, point.id === selectedId)}
            position={[point.latitudeCenter, point.longitudeCenter]}
            zIndexOffset={point.id === selectedId ? 1000 : point.orders}
            eventHandlers={{ click: () => onSelect(point.id) }}
          >
            <Popup>
              <strong translate="no">{point.address}</strong>
              <br />
              {t("analytics.orders")}: {number(point.orders, locale)}
              <br />
              {t("analytics.customers")}: {number(point.customers, locale)}
              <br />
              {t("analytics.food")}: {money(point.orderedFoodAmount, locale)}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
