import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Compass, Target } from "lucide-react";
import type { Tree } from "../types";
import { PILOT, PILOT_BOUNDS, type PilotStats } from "../pilot";
import { AKTAU_CENTER, OSM_STYLE } from "../mapStyle";
import { treeKey } from "../offline/tasks";
import { DISTRICTS, districtsGeoJSON, labelPoint } from "../districts";

/** OSM-id 10 микрорайона: его граница рисуется слоем пилота, а не общей линией микрорайонов */
const PILOT_OSM_ID = 327567974;

/** Ниже этого масштаба номера микрорайонов не подписываются — иначе каша */
const DISTRICT_LABEL_ZOOM = 13;

interface TreeMapProps {
  trees: Tree[];
  onSelectTree: (tree: Tree) => void;
  /** Прогресс пилотного квартала (считается по всем деревьям, без учёта фильтров) */
  pilot?: PilotStats;
  /** Ключи деревьев (treeKey) с открытыми задачами — отмечаются на маркере */
  taskTreeKeys?: Set<string>;
  /** Показать точку на карте (из списка задач). seq меняется при каждом запросе. */
  focus?: { lat: number; lon: number; seq: number } | null;
}

const NO_KEYS = new Set<string>();

const CONDITION_COLORS: Record<string, string> = {
  good: "#16a34a",
  fair: "#eab308",
  poor: "#dc2626",
};

export function TreeMap({ trees, onSelectTree, pilot, taskTreeKeys = NO_KEYS, focus }: TreeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: OSM_STYLE,
      center: AKTAU_CENTER,
      zoom: 13.5,
      maxZoom: 19,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), "bottom-right");
    map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }),
      "bottom-right"
    );

    // Подписи микрорайонов — HTML-метки: у растрового стиля OSM нет шрифтов для текстовых слоёв
    const labels = DISTRICTS.map((d) => {
      const el = document.createElement("div");
      el.className = "district-label";
      el.textContent = d.num ?? d.short;
      el.title = d.name;
      return new maplibregl.Marker({ element: el }).setLngLat(labelPoint(d));
    });
    let labelsShown = false;
    const syncLabels = () => {
      const show = map.getZoom() >= DISTRICT_LABEL_ZOOM;
      if (show === labelsShown) return;
      labelsShown = show;
      labels.forEach((m) => (show ? m.addTo(map) : m.remove()));
    };
    map.on("zoomend", syncLabels);

    map.on("load", () => {
      map.addSource("districts", { type: "geojson", data: districtsGeoJSON().polygons });
      map.addLayer({
        id: "districts-outline",
        type: "line",
        source: "districts",
        filter: ["!=", ["get", "osm"], PILOT_OSM_ID],
        paint: { "line-color": "#1e293b", "line-opacity": 0.7, "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1.2, 16, 2.5] },
      });
      syncLabels();
      map.addSource("pilot", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: { name: PILOT.name },
          geometry: { type: "Polygon", coordinates: [PILOT.polygon] },
        },
      });
      map.addLayer({
        id: "pilot-fill",
        type: "fill",
        source: "pilot",
        paint: { "fill-color": "#15803d", "fill-opacity": 0.08 },
      });
      map.addLayer({
        id: "pilot-outline",
        type: "line",
        source: "pilot",
        paint: { "line-color": "#15803d", "line-width": 3, "line-opacity": 0.9 },
      });
    });

    mapRef.current = map;

    return () => {
      labels.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    trees.forEach((tree) => {
      const el = document.createElement("button");
      el.type = "button";
      const hasTask = taskTreeKeys.has(treeKey(tree));
      el.className = `tree-marker ${tree.id < 0 ? "pending-marker" : ""} ${hasTask ? "has-task" : ""}`;
      el.title = `${tree.species} (${tree.height_m} м) • ${tree.condition}${hasTask ? " • есть задача" : ""}`;
      el.style.backgroundColor = CONDITION_COLORS[tree.condition] || "#16a34a";
      el.style.border = tree.id < 0 ? "3px dashed #ffffff" : "2px solid #ffffff";
      el.onclick = () => onSelectTree(tree);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([tree.longitude, tree.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
    };
  }, [trees, onSelectTree, taskTreeKeys]);

  useEffect(() => {
    if (!focus || !mapRef.current) return;
    mapRef.current.flyTo({ center: [focus.lon, focus.lat], zoom: 17, essential: true });
  }, [focus]);

  const handleCenterAktau = () => {
    if (!mapRef.current) return;
    mapRef.current.flyTo({
      center: AKTAU_CENTER,
      zoom: 13.5,
      essential: true,
    });
  };

  const handleFlyToPilot = () => {
    mapRef.current?.fitBounds(PILOT_BOUNDS, { padding: 60, maxZoom: 17 });
  };

  return (
    <div className="map-container" data-testid="tree-map">
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />

      {/* Floating map HUD: Legend & Total stats */}
      <div className="map-hud-top">
        <div className="map-hud-card">
          <span style={{ fontWeight: 700, color: "var(--color-primary)" }}>
            Ақтау • {trees.length} дер.
          </span>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: "#16a34a" }} />
            <span>Хор.</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: "#eab308" }} />
            <span>Ср.</span>
          </div>
          <div className="legend-item">
            <span className="legend-dot" style={{ background: "#dc2626" }} />
            <span>Слаб.</span>
          </div>
          {taskTreeKeys.size > 0 && (
            <div className="legend-item">
              <span className="legend-task-dot" />
              <span>Задача</span>
            </div>
          )}
        </div>

        {pilot && (
          <div className="map-hud-card pilot-card" data-testid="pilot-progress">
            <div style={{ display: "flex", justifyContent: "space-between", width: "100%", gap: 8 }}>
              <strong>Пилот · {PILOT.name}</strong>
              <span>
                <strong>{pilot.real}</strong> / {PILOT.target}
              </span>
            </div>
            <div className="progress-bar" aria-label={`Пилот: ${pilot.percent}%`}>
              <div className="progress-fill" style={{ width: `${pilot.percent}%` }} />
            </div>
            {pilot.poor > 0 && (
              <span style={{ color: "#dc2626" }}>Слабых в квартале: {pilot.poor}</span>
            )}
          </div>
        )}
      </div>

      {/* Re-center button */}
      <div className="map-hud-bottom">
        <button
          type="button"
          className="btn-map-control"
          onClick={handleCenterAktau}
          title="Вернуться к центру Актау"
        >
          <Compass size={16} /> Центр города
        </button>
        <button
          type="button"
          className="btn-map-control"
          onClick={handleFlyToPilot}
          title="Показать пилотный квартал"
        >
          <Target size={16} /> Пилот
        </button>
      </div>
    </div>
  );
}
