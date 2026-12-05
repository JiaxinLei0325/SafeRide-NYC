import { useEffect, useState } from "react";
import { Canvas, divIcon } from "leaflet";
import { useReducedMotion } from "framer-motion";
import { useTheme } from "./Theme";
Canvas.mergeOptions({ tolerance: 10 });
import {
  MapContainer,
  GeoJSON,
  CircleMarker,
  Marker,
  Tooltip,
  Popup,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Plus, Minus, LocateFixed } from "lucide-react";
import type { Geography, Station, Resource } from "../types/data";
import {
  aggregate,
  scaleCeiling,
  routeColors,
  serviceRoute,
} from "../lib/data";
export type Layer = "network" | "incidents" | "ridership" | "rate";
const beacon = divIcon({
  className: "selected-beacon",
  html: "<span></span><span></span><i></i>",
  iconSize: [44, 44],
  iconAnchor: [22, 22],
});
const center: [number, number] = [40.735, -73.96];
function Controller({
  station,
  reset,
  onZoom,
}: {
  station: Station | null;
  reset: number;
  onZoom: (n: number) => void;
}) {
  const map = useMap();
  const reduced = useReducedMotion();
  useEffect(() => {
    if (station)
      map.flyTo([station.lat, station.lng], 15, {
        duration: 0.85,
        animate: !reduced,
      });
  }, [station, map, reduced]);
  useEffect(() => {
    if (reset) map.flyTo(center, 11, { animate: !reduced });
  }, [reset, map, reduced]);
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  return (
    <div className="map-controls">
      <button aria-label="Zoom in" onClick={() => map.zoomIn()}>
        <Plus size={19} />
      </button>
      <button aria-label="Zoom out" onClick={() => map.zoomOut()}>
        <Minus size={19} />
      </button>
      <button
        aria-label="Reset map view"
        onClick={() => map.flyTo(center, 11, { animate: !reduced })}
      >
        <LocateFixed size={19} />
      </button>
    </div>
  );
}
export function RouteBadges({ routes }: { routes: string[] }) {
  return (
    <span className="badges">
      {routes.map((r) => (
        <span
          key={r}
          style={{
            background: routeColors[r] ?? "#6b7280",
            color: ["N", "Q", "R", "W"].includes(r) ? "#252525" : "white",
          }}
        >
          {r}
        </span>
      ))}
    </span>
  );
}
export default function SubwayMap({
  geo,
  stations,
  selected,
  onSelect,
  stationStats,
  layer,
  route,
  reset,
  resources,
}: {
  geo: Geography;
  stations: Station[];
  selected: Station | null;
  onSelect: (s: Station) => void;
  stationStats: Map<string, ReturnType<typeof aggregate>>;
  layer: Layer;
  route: string;
  reset: number;
  resources: Resource[];
}) {
  const [zoom, setZoom] = useState(11);
  const { theme } = useTheme();
  const dark = theme === "dark";
  const stats = stationStats;
  const values = [...stats.values()]
    .map((s) => (layer === "network" ? null : s[layer]))
    .filter((n): n is number => n !== null);
  const max = scaleCeiling(values);
  const colors = dark
    ? ["#253a56", "#31588a", "#3c79bb", "#70a8ed", "#c4ddff"]
    : ["#dbeafe", "#93c5fd", "#3b82f6", "#1d4ed8", "#172554"];
  return (
    <MapContainer
      center={center}
      zoom={11}
      minZoom={9}
      maxZoom={18}
      zoomControl={false}
      className="subway-map"
      preferCanvas
    >
      <Controller station={selected} reset={reset} onZoom={setZoom} />
      {geo.boroughs && (
        <GeoJSON
          data={geo.boroughs}
          style={{
            color: dark ? "#344257" : "#cbd3d4",
            weight: 1,
            fillColor: dark ? "#1c2938" : "#fbfcfa",
            fillOpacity: 1,
          }}
          onEachFeature={(f, l) =>
            l.bindTooltip(f.properties?.boroname ?? "NYC", {
              sticky: true,
              className: "borough-tooltip",
            })
          }
        />
      )}
      {geo.lines && (
        <GeoJSON
          key={route}
          data={geo.lines}
          filter={(f) =>
            !route ||
            serviceRoute(String(f.properties?.service ?? "")) === route
          }
          style={(f) => ({
            color:
              routeColors[serviceRoute(String(f?.properties?.service ?? ""))] ??
              "#778591",
            weight: zoom > 13 ? 4 : 2.7,
            opacity: 0.72,
          })}
        />
      )}
      {stations.map((s) => {
        const a = stats.get(s.id) ?? aggregate([]);
        const value = layer === "network" ? null : a[layer];
        const active = selected?.id === s.id;
        const color =
          layer === "network"
            ? dark
              ? "#182638"
              : "#fff"
            : value === null
              ? dark
                ? "#39485a"
                : "#d2d7de"
              : colors[Math.min(4, Math.floor((value / max) * 4))];
        return (
          <CircleMarker
            key={s.id}
            center={[s.lat, s.lng]}
            radius={active ? 9 : zoom > 13 ? 6 : 4}
            pathOptions={{
              color: active
                ? dark
                  ? "#83b5ff"
                  : "#1157d5"
                : dark
                  ? "#92a4bb"
                  : "#536471",
              weight: active ? 3 : 1.3,
              fillColor: color,
              fillOpacity: 1,
            }}
            eventHandlers={{ click: () => onSelect(s) }}
          >
            <Tooltip
              direction="top"
              permanent={zoom >= 16}
              opacity={1}
              className="station-tooltip"
            >
              <div className="preview">
                <strong>{s.name}</strong>
                <div>
                  {s.borough} · <RouteBadges routes={s.routes} />
                </div>
                <p>
                  Crimes against riders: {a.incidents ?? "Unavailable"}
                  <br />
                  Est. entries: {a.ridership?.toLocaleString() ?? "Unavailable"}
                  <br />
                  Incidents / million: {a.rate?.toFixed(2) ?? "Unavailable"}
                </p>
                <small>
                  {a.dates.length
                    ? `${a.dates[0]} – ${a.dates.at(-1)}`
                    : "Research data pending"}{" "}
                  · {a.paired}/{a.rows} matched records
                </small>
              </div>
            </Tooltip>
          </CircleMarker>
        );
      })}
      {selected && (
        <Marker
          position={[selected.lat, selected.lng]}
          icon={beacon}
          interactive={false}
          keyboard={false}
        />
      )}{" "}
      {resources.map((r, i) => (
        <CircleMarker
          key={"r" + i}
          center={[r.lat, r.lng]}
          radius={7}
          pathOptions={{
            color: "#0f766e",
            fillColor: "#ccfbf1",
            fillOpacity: 1,
          }}
        >
          <Popup>
            <strong>{r.name}</strong>
            <p>{r.category}</p>
            <p>Source: {r.source}</p>
            <small>
              Community support resource; no causal relationship with reported
              incidents is implied.
            </small>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
