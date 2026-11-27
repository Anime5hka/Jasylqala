import { describe, expect, it } from "vitest";
import { DISTRICTS, districtOf, labelPoint, pointInRing } from "../districts";
import { PILOT } from "../pilot";

describe("микрорайоны Актау", () => {
  it("загружены из OSM и замкнуты", () => {
    expect(DISTRICTS.length).toBeGreaterThan(50);
    for (const d of DISTRICTS) {
      expect(d.ring[0]).toEqual(d.ring[d.ring.length - 1]);
      expect(d.short).toBeTruthy();
    }
  });

  it("определяет микрорайон по точке", () => {
    expect(districtOf(43.6515, 51.158)?.short).toBe("10 мкр");
    expect(districtOf(43.6549, 51.1552)?.short).toBe("11 мкр");
    // море и степь — вне города
    expect(districtOf(43.65, 51.10)).toBeNull();
    expect(districtOf(43.80, 51.40)).toBeNull();
  });

  it("10 микрорайон — тот же участок OSM, что и пилот (граница с тех пор слегка уточнена в OSM)", () => {
    const d = DISTRICTS.find((x) => x.num === "10")!;
    expect(d.osm).toBe(327567974);
    // почти все вершины пилота внутри или на границе микрорайона из OSM
    const near = PILOT.polygon.filter(([lon, lat]) =>
      pointInRing(lat, lon, d.ring) || d.ring.some(([x, y]) => Math.hypot(x - lon, y - lat) < 0.0003));
    expect(near.length / PILOT.polygon.length).toBeGreaterThan(0.9);
  });

  it("подпись стоит внутри своего микрорайона", () => {
    for (const d of DISTRICTS) {
      const [lon, lat] = labelPoint(d);
      const inside = pointInRing(lat, lon, d.ring) || d.ring.some(([x, y]) => x === lon && y === lat);
      expect(inside, d.short).toBe(true);
    }
  });
});
