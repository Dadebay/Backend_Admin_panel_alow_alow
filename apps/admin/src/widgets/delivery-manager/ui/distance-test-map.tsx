import { useEffect } from "react";
import { divIcon, type LatLngTuple } from "leaflet";
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { MAP_ATTRIBUTION, MAP_TILE_URL } from "@/src/shared/map";
import type { GeoPoint } from "../model/distance-fee";

export type TestBranch = GeoPoint & { id: string; name: string };

const CENTER: LatLngTuple = [37.9601, 58.3261];

const branchIcon = divIcon({
  className: "distance-test-pin distance-test-pin--branch",
  html: "<span></span>",
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});
const pointIcon = divIcon({
  className: "distance-test-pin distance-test-pin--point",
  html: "<span></span>",
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function Controller({
  branches,
  onPick,
}: {
  branches: readonly TestBranch[];
  onPick: (point: GeoPoint) => void;
}) {
  const map = useMap();
  useMapEvents({
    click(event) {
      onPick({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    },
  });
  useEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      map.invalidateSize({ animate: false }),
    );
    const observer = new ResizeObserver(() =>
      map.invalidateSize({ animate: false }),
    );
    observer.observe(map.getContainer());
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);
  const signature = branches.map((b) => `${b.latitude}:${b.longitude}`).join("|");
  useEffect(() => {
    if (!branches.length) return;
    if (branches.length === 1) {
      map.setView([branches[0]!.latitude, branches[0]!.longitude], 12, {
        animate: false,
      });
      return;
    }
    map.fitBounds(
      branches.map((b) => [b.latitude, b.longitude] as LatLngTuple),
      { animate: false, padding: [40, 40], maxZoom: 13 },
    );
    // `signature` stands in for the coordinates so a new array identity does
    // not refit the map after the user has panned it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signature]);
  return null;
}

export function DistanceTestMap({
  branches,
  point,
  nearest,
  onPick,
}: {
  branches: readonly TestBranch[];
  point: GeoPoint | null;
  nearest: TestBranch | null;
  onPick: (point: GeoPoint) => void;
}) {
  return (
    <div className="distance-test-map" data-testid="distance-test-map">
      <MapContainer center={CENTER} zoom={11} scrollWheelZoom keyboard>
        <TileLayer attribution={MAP_ATTRIBUTION} url={MAP_TILE_URL} />
        <Controller branches={branches} onPick={onPick} />
        {branches.map((branch) => (
          <Marker
            key={branch.id}
            icon={branchIcon}
            position={[branch.latitude, branch.longitude]}
            interactive={false}
          >
            <Tooltip direction="top" offset={[0, -10]} permanent={branches.length <= 4}>
              {branch.name}
            </Tooltip>
          </Marker>
        ))}
        {point && (
          <Marker icon={pointIcon} position={[point.latitude, point.longitude]} interactive={false} />
        )}
        {point && nearest && (
          <Polyline
            positions={[
              [nearest.latitude, nearest.longitude],
              [point.latitude, point.longitude],
            ]}
            pathOptions={{ color: "#EC7A1B", weight: 3, dashArray: "6 6" }}
          />
        )}
      </MapContainer>
    </div>
  );
}
