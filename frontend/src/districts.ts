import data from "./data/aktau-districts.json";

/**
 * Микрорайоны Актау — границы из OpenStreetMap (© участники OpenStreetMap, ODbL).
 * Обновить: node scripts/fetch-districts.mjs. Считается на клиенте, работает без интернета.
 */
export interface District {
  osm: number;
  name: string;
  name_kk: string;
  /** «10 мкр», «Шыгыс-2» */
  short: string;
  /** Номер микрорайона («10», «3А») или null для массивов и промзон */
  num: string | null;
  /** [lon, lat], замкнутое кольцо */
  ring: [number, number][];
}

export const DISTRICTS = data.districts as District[];
export const DISTRICTS_SOURCE = data.source;

interface Indexed {
  d: District;
  box: [number, number, number, number]; // minLon, minLat, maxLon, maxLat
  area: number;
}

const INDEX: Indexed[] = DISTRICTS.map((d) => {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity, a = 0;
  d.ring.forEach(([lon, lat], i) => {
    minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    const [lon2, lat2] = d.ring[(i + 1) % d.ring.length];
    a += lon * lat2 - lon2 * lat;
  });
  return { d, box: [minLon, minLat, maxLon, maxLat], area: Math.abs(a / 2) };
});

export function pointInRing(lat: number, lon: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Микрорайон, в котором стоит точка. Если границы в OSM накладываются (4 и 4А), берётся меньший. */
export function districtOf(lat: number, lon: number): District | null {
  let best: Indexed | null = null;
  for (const it of INDEX) {
    const [a, b, c, e] = it.box;
    if (lon < a || lon > c || lat < b || lat > e) continue;
    if (pointInRing(lat, lon, it.d.ring) && (!best || it.area < best.area)) best = it;
  }
  return best?.d ?? null;
}

/** Точка для подписи: центр масс кольца, а если он вне полигона (вогнутая форма) — ближайшая вершина к нему. */
export function labelPoint(d: District): [number, number] {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < d.ring.length - 1; i++) {
    const [x0, y0] = d.ring[i], [x1, y1] = d.ring[i + 1];
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  const c: [number, number] = a ? [cx / (3 * a), cy / (3 * a)] : d.ring[0];
  if (pointInRing(c[1], c[0], d.ring)) return c;
  let near = d.ring[0], dist = Infinity;
  for (const p of d.ring) {
    const q = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
    if (q < dist) { dist = q; near = p; }
  }
  return near;
}

/** Название для людей: «25 микрорайон» (в OSM бывает «микрорайон 25»), иначе как в OSM. */
export function districtName(d: District): string {
  return d.num ? `${d.num} микрорайон` : d.name;
}

/** GeoJSON для карты: полигоны и точки подписей. */
export function districtsGeoJSON() {
  return {
    polygons: {
      type: "FeatureCollection" as const,
      features: DISTRICTS.map((d) => ({
        type: "Feature" as const,
        properties: { osm: d.osm, short: d.short },
        geometry: { type: "Polygon" as const, coordinates: [d.ring] },
      })),
    },
  };
}
