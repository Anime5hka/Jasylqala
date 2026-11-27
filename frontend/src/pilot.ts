import type { Tree } from "./types";

/**
 * Пилотный квартал Актау (кейс: «1 квартал, 300 деревьев») — 10 микрорайон.
 * Граница — ровно 10 микрорайон из data/aktau-districts.json (OpenStreetMap, way 327567974,
 * © участники OpenStreetMap, ODbL); тест districts.test.ts следит, что они совпадают.
 * Дублирует backend/app/pilot.py — при смене квартала правьте оба файла.
 * Считается на клиенте, чтобы прогресс был виден и без интернета.
 */
export const PILOT = {
  id: "aktau-mkr-10",
  name: "10 микрорайон",
  target: 300,
  // [lon, lat], замкнутое кольцо
  polygon: [
    [51.152945, 43.652411],
    [51.15304, 43.652449],
    [51.153191, 43.652462],
    [51.155625, 43.652638],
    [51.15737, 43.652752],
    [51.158357, 43.652899],
    [51.159355, 43.653221],
    [51.161321, 43.654207],
    [51.162862, 43.652771],
    [51.163838, 43.653311],
    [51.166467, 43.650598],
    [51.166446, 43.650229],
    [51.166411, 43.650052],
    [51.166301, 43.649935],
    [51.165857, 43.649678],
    [51.164033, 43.648728],
    [51.163594, 43.648603],
    [51.163151, 43.648506],
    [51.162497, 43.648471],
    [51.162229, 43.648466],
    [51.161848, 43.648461],
    [51.160523, 43.648441],
    [51.158829, 43.648462],
    [51.158488, 43.648445],
    [51.158152, 43.648377],
    [51.157791, 43.648234],
    [51.157309, 43.647986],
    [51.157211, 43.647936],
    [51.157137, 43.647915],
    [51.157064, 43.647917],
    [51.156963, 43.647955],
    [51.156765, 43.648148],
    [51.156735, 43.648221],
    [51.156038, 43.648936],
    [51.155874, 43.649034],
    [51.154879, 43.65006],
    [51.153295, 43.651622],
    [51.152836, 43.65209],
    [51.152801, 43.652184],
    [51.152792, 43.652256],
    [51.152831, 43.652325],
    [51.152945, 43.652411],
  ] as [number, number][],
};

export const PILOT_BOUNDS: [[number, number], [number, number]] = [
  [Math.min(...PILOT.polygon.map((p) => p[0])), Math.min(...PILOT.polygon.map((p) => p[1]))],
  [Math.max(...PILOT.polygon.map((p) => p[0])), Math.max(...PILOT.polygon.map((p) => p[1]))],
];

export function isInPilot(lat: number, lon: number): boolean {
  let inside = false;
  const ring = PILOT.polygon;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    if (y1 > lat !== y2 > lat) {
      const xCross = x1 + ((lat - y1) * (x2 - x1)) / (y2 - y1);
      if (lon < xCross) inside = !inside;
    }
  }
  return inside;
}

export interface PilotStats {
  /** Реальные (не демо) деревья в квартале, включая ещё не отправленные с телефона */
  real: number;
  total: number;
  poor: number;
  percent: number;
}

export function pilotStats(trees: Tree[]): PilotStats {
  const inZone = trees.filter((t) => isInPilot(t.latitude, t.longitude));
  const real = inZone.filter((t) => !t.is_demo).length;
  return {
    real,
    total: inZone.length,
    poor: inZone.filter((t) => t.condition === "poor").length,
    percent: Math.min(100, Math.round((real / PILOT.target) * 100)),
  };
}

/** Расстояние в метрах (haversine). */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export interface NearbyTree {
  tree: Tree;
  distance: number;
}

/**
 * Радиус поиска возможных дублей. GPS телефона ошибается на 5–15 м, поэтому ищем
 * в пределах его точности; если точку поставили вручную на карте — в пределах 5 м.
 */
export function duplicateRadiusM(accuracy: number | null): number {
  if (accuracy === null) return 5;
  return Math.min(20, Math.max(5, accuracy));
}

/** Уже внесённые деревья в радиусе radiusM, ближайшие первыми — чтобы не внести дерево дважды. */
export function findNearbyTrees(
  trees: Tree[],
  lat: number,
  lon: number,
  radiusM: number,
  limit = 3
): NearbyTree[] {
  return trees
    .map((tree) => ({ tree, distance: distanceM(lat, lon, tree.latitude, tree.longitude) }))
    .filter((n) => n.distance <= radiusM)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}
