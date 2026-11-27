// Границы микрорайонов Актау из OpenStreetMap (© участники OpenStreetMap, ODbL).
// node scripts/fetch-districts.mjs [--from выгрузка.json]  →  frontend/src/data/aktau-districts.json
// --from: готовый ответ Overpass (out geom), если серверы недоступны
// Берём place=neighbourhood|quarter|suburb в городской части Актау (вдоль моря, до промзон).
import { readFileSync, writeFileSync } from "node:fs";

const BBOX = [43.615, 51.11, 43.705, 51.2]; // юг, запад, север, восток
const OUT = new URL("../frontend/src/data/aktau-districts.json", import.meta.url);
const query = `[out:json][timeout:120];way["place"~"suburb|quarter|neighbourhood"](${BBOX.join(",")});out geom;`;

// Overpass часто отвечает 502/504 под нагрузкой — несколько попыток по разным серверам
const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
async function load() {
  for (let i = 0; i < 6; i++) {
    const url = SERVERS[i % SERVERS.length];
    try {
      const res = await fetch(url + "?data=" + encodeURIComponent(query), { headers: { "User-Agent": "aktau-districts-script/1.0" }, signal: AbortSignal.timeout(90000) });
      if (res.ok) return await res.json();
      console.warn(url, res.status);
    } catch (e) {
      console.warn(url, e.message);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error("Overpass не ответил");
}
const from = process.argv.indexOf("--from");
const { elements } = from > 0 ? JSON.parse(readFileSync(process.argv[from + 1], "utf8")) : await load();
const inBox = (g) => { const lat = g.reduce((a, p) => a + p.lat, 0) / g.length, lon = g.reduce((a, p) => a + p.lon, 0) / g.length; return lat > BBOX[0] && lat < BBOX[2] && lon > BBOX[1] && lon < BBOX[3]; };

/** «10 микрорайон», «микрорайон 18», «22-й микрорайон» → номер «10», «18», «22»; иначе null */
function number(name) {
  const m = name.match(/(?:^|\s)(\d{1,2}[А-ЯA-Z]?)(?:-й)?(?:\s|$)/u);
  return m && /микрорайон|шағын/i.test(name) ? m[1] : null;
}
function short(name) {
  const n = number(name);
  if (n) return `${n} мкр`;
  return name
    .replace(/^(жилой массив|квартал|микрорайон)\s+/i, "")
    .replace(/\s+(микрорайон|шағын ауданы)$/i, "")
    .trim();
}
const area = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(a / 2);
};

const districts = elements
  .filter((e) => e.type === "way" && e.geometry?.length > 3 && e.tags?.name && /suburb|quarter|neighbourhood/.test(e.tags.place || "") && inBox(e.geometry))
  .map((e) => {
    const ring = e.geometry.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]);
    const [a, b] = [ring[0], ring[ring.length - 1]];
    if (a[0] !== b[0] || a[1] !== b[1]) ring.push(a);
    const name = e.tags["name:ru"] || e.tags.name;
    return { osm: e.id, name, name_kk: e.tags["name:kk"] || e.tags.name, short: short(name), num: number(name), area: area(ring), ring };
  })
  .sort((x, y) => (parseInt(x.num) || 999) - (parseInt(y.num) || 999) || x.short.localeCompare(y.short, "ru"))
  .map(({ area: _a, ...d }) => d);

writeFileSync(OUT, JSON.stringify({ source: "© участники OpenStreetMap, ODbL", fetched: new Date().toISOString().slice(0, 10), districts }) + "\n");
console.log(districts.length, "районов:", districts.map((d) => d.short).join(", "));
