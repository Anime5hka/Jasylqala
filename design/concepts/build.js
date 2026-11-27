// Собирает страницу сравнения дизайна: 4 концепции × 4 стиля.
// node design/concepts/build.js frontend/public/designs.html [--raw <dir> [--style <id>]]
//   --raw: каждый экран отдельной страницей 1:1 (для shots.mjs — скриншоты и проверка границ)
const fs = require('fs'), path = require('path');
const HERE = __dirname;
const outFile = process.argv[2];

/* ---------- иконки ---------- */
const ICONS = {
  tree: '<path d="M12 3l5 7h-3l4 6H6l4-6H7z"/><path d="M12 16v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>',
  cloud: '<path d="M7 18a5 5 0 1 1 1-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8"/><path d="M12 12v8M9 17l3 3 3-3"/>',
  map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
  locate: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  drop: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1L20 20M8.1 15.9L20 4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="4"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  chevr: '<path d="M9 6l6 6-6 6"/>',
  chevd: '<path d="M6 9l6 6 6-6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  qr: '<rect x="4" y="4" width="6" height="6"/><rect x="14" y="4" width="6" height="6"/><rect x="4" y="14" width="6" height="6"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18v2M18 14h2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 8"/>',
  nav: '<path d="M12 2l7 19-7-4-7 4z"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  dots: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14-5l-2 2M4 13a8 8 0 0 0 14 5l2-2"/><path d="M4 4v4h4M20 20v-4h-4"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  height: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  minus: '<path d="M5 12h14"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  leaf: '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l8-8"/>',
  pin: '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
};
const icon = (name, size = 20, sw = 2) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none">${ICONS[name]}</svg>`;

/* ---------- данные: 8 демо-деревьев из backend/app/seed.py ---------- */
// Кадр карты в макетах: долгота 51.14499…51.17999, широта 43.64200…43.66798 (центр города у моря).
// Деревья и микрорайоны проецируются одинаково, поэтому дерево стоит в своём настоящем квартале.
const FRAME = { lon0: 51.14499, lonSpan: 0.035, latTop: 43.66798, latSpan: 0.02598 };
const fx = (lon) => (lon - FRAME.lon0) / FRAME.lonSpan;
const fy = (lat) => (FRAME.latTop - lat) / FRAME.latSpan;
const SEED = { 1: [43.6512, 51.1578, 'g', true], 2: [43.6485, 51.1631, 'g'], 3: [43.6540, 51.1495, 'f', true], 4: [43.6578, 51.1662, 'g'],
  5: [43.6601, 51.1590, 'p', true], 6: [43.6458, 51.1704, 'g'], 7: [43.6531, 51.1742, 'f'], 8: [43.6635, 51.1532, 'g'] };
const TREES = Object.fromEntries(Object.entries(SEED).map(([id, [lat, lon, c, task]]) => [id, { fx: fx(lon), fy: fy(lat), c, task: !!task }]));

/* ---------- микрорайоны Актау из OpenStreetMap (frontend/src/data/aktau-districts.json) ---------- */
const DISTRICTS = JSON.parse(fs.readFileSync(path.join(HERE, '../../frontend/src/data/aktau-districts.json'), 'utf8')).districts
  .map((d) => ({ ...d, pts: d.ring.map(([lon, lat]) => [fx(lon), fy(lat)]) }))
  .filter((d) => d.pts.some(([x, y]) => x > -0.1 && x < 1.1 && y > -0.1 && y < 1.1));
function inPoly(x, y, pts) {
  let k = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) k = !k;
  }
  return k;
}
function labelAt(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], f = x0 * y1 - x1 * y0; a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f; }
  return a ? [cx / (3 * a), cy / (3 * a)] : pts[0];
}
// Берег: левее самых западных кварталов в каждой полосе по высоте
const COAST = (() => {
  const rows = 24, xs = [];
  for (let i = 0; i <= rows; i++) {
    const y = i / rows; let m = Infinity;
    for (const d of DISTRICTS) for (const [x, yy] of d.pts) if (Math.abs(yy - y) < 0.06) m = Math.min(m, x);
    xs.push(m);
  }
  for (let i = 0; i <= rows; i++) if (!isFinite(xs[i])) xs[i] = xs[i - 1] ?? xs.find(isFinite);
  return xs.map((x, i) => Math.min(x, xs[i - 1] ?? x, xs[i + 1] ?? x) - 0.03);
})();

/* ---------- карта макета: настоящие кварталы, цвета — CSS-классы m-* и mk-* из стиля ---------- */
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function map(o) {
  const w = o.w, h = o.h, s = o.ms || 1;
  const k = Math.max(0.7, Math.min(w, h) / 420);
  const P = (pts) => pts.map(([x, y]) => `${(x * w).toFixed(1)},${(y * h).toFixed(1)}`).join(' ');
  let out = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block">`;
  out += `<rect class="m-land" width="${w}" height="${h}"/>`;
  // кварталы; промежутки между ними — улицы
  out += `<g class="m-block m-road" stroke-width="${(2.4 * k).toFixed(1)}" stroke-linejoin="round">`;
  for (const d of DISTRICTS) if (d.num !== '10') out += `<polygon points="${P(d.pts)}"/>`;
  out += `</g>`;
  // условная застройка внутри кварталов — только фактура, дома не настоящие
  if (Math.min(w, h) >= 120) {
    const r = rng(o.seed || 7), cell = 16 * k, inAny = (x, y) => DISTRICTS.some((d) => d.num !== '10' && inPoly(x / w, y / h, d.pts));
    out += `<g class="m-bld">`;
    for (let y = cell / 2; y < h; y += cell) for (let x = cell / 2; x < w; x += cell) {
      if (r() < 0.45) continue;
      const bw = cell * (0.35 + r() * 0.35), bh = cell * (0.3 + r() * 0.3);
      if (!inAny(x - bw / 2 - 3, y - bh / 2 - 3) || !inAny(x + bw / 2 + 3, y + bh / 2 + 3)) continue;
      out += `<rect x="${(x - bw / 2).toFixed(0)}" y="${(y - bh / 2).toFixed(0)}" width="${bw.toFixed(0)}" height="${bh.toFixed(0)}" rx="1.5"/>`;
    }
    out += `</g>`;
  }
  // море
  let sea = `M0 0H${(COAST[0] * w).toFixed(1)}`;
  COAST.forEach((x, i) => { sea += `L${(x * w).toFixed(1)} ${((i / (COAST.length - 1)) * h).toFixed(1)}`; });
  out += `<path class="m-sea" d="${sea}H0Z"/>`;
  // пилот — 10 микрорайон
  const d10 = DISTRICTS.find((d) => d.num === '10');
  out += `<polygon class="m-park" points="${P(d10.pts)}" stroke-width="${2 * k}" stroke-linejoin="round"/>`;
  // номера микрорайонов
  if (Math.min(w, h) >= 200 && o.labels !== false) {
    const fs_ = (8.5 * Math.min(k, 1.3)).toFixed(1);
    for (const d of DISTRICTS) {
      if (!d.num) continue;
      const [lx, ly] = labelAt(d.pts);
      if (lx < 0.04 || lx > 0.96 || ly < 0.03 || ly > 0.97 || !inPoly(lx, ly, d.pts) || lx < COAST[Math.round(ly * (COAST.length - 1))]) continue;
      out += `<text class="m-dl" x="${(lx * w).toFixed(1)}" y="${(ly * h).toFixed(1)}" font-size="${fs_}" font-weight="700" text-anchor="middle" dominant-baseline="middle" style="font-family:var(--font)">${d.num}</text>`;
    }
  }
  if (o.pilotLabel) {
    const by = Math.max(...d10.pts.map((p) => p[1])) + 0.035;
    const bx = d10.pts.reduce((a, p) => a + p[0], 0) / d10.pts.length;
    out += `<text class="m-lbl" x="${bx * w}" y="${by * h}" font-size="${11 * Math.min(k, 1.15)}" font-weight="700" text-anchor="middle" stroke-width="3" paint-order="stroke" style="font-family:var(--font)">Пилот · 10 мкр</text>`;
  }
  const P2 = (id) => [TREES[id].fx * w, TREES[id].fy * h];
  if (o.me && o.route) {
    const [mx, my] = [o.me[0] * w, o.me[1] * h], [tx, ty] = P2(o.route);
    out += `<path d="M${mx} ${my}L${tx} ${ty}" style="stroke:var(--blue)" stroke-width="${3 * s}" stroke-dasharray="${2 * s} ${6 * s}" stroke-linecap="round"/>`;
  }
  const only = o.only ? new Set(o.only) : null;
  for (const id of Object.keys(TREES)) {
    if (only && !only.has(+id)) continue;
    const t = TREES[id]; const [x, y] = P2(id);
    if (+id === o.sel) out += `<circle class="mk-sel" cx="${x}" cy="${y}" r="${20 * s}" fill-opacity=".16" stroke-width="2"/>`;
    if (t.task && o.tasks !== false) out += `<circle class="mk-task" cx="${x}" cy="${y}" r="${13 * s}" fill="none" stroke-width="1.6"/>`;
    if (t.c === 'g') out += `<circle class="mk g" cx="${x}" cy="${y}" r="${7.5 * s}" stroke-width="2.5"/>`;
    if (t.c === 'f') out += `<circle class="mk f" cx="${x}" cy="${y}" r="${7.5 * s}" stroke-width="2.5"/><circle class="mk fi" cx="${x}" cy="${y}" r="${5 * s}" stroke-width="${3.6 * s}"/>`;
    if (t.c === 'p') { const q = 7.5 * s; out += `<rect class="mk p" x="${x - q}" y="${y - q}" width="${2 * q}" height="${2 * q}" stroke-width="2.5" transform="rotate(45 ${x} ${y})"/>`; }
    if (o.nums && o.nums[id]) out += `<g><circle class="mk-num" cx="${x + 12 * s}" cy="${y - 12 * s}" r="${8 * s}"/><text class="mk-numt" x="${x + 12 * s}" y="${y - 12 * s + 3.6 * s}" font-size="${10 * s}" font-weight="700" text-anchor="middle" style="font-family:var(--font)">${o.nums[id]}</text></g>`;
  }
  // метка «дерево здесь» — точка, поставленная кликом по карте (ПК)
  if (o.pin) {
    const d10p = DISTRICTS.find((d) => d.num === "10");
    const [lx, ly] = labelAt(d10p.pts);
    const [px, py] = Array.isArray(o.pin) ? o.pin : [lx + 0.1, ly - 0.03];
    const x = px * w, y = py * h, q = 12 * s;
    out += `<ellipse cx="${x}" cy="${y}" rx="${5 * s}" ry="${2.2 * s}" style="fill:var(--ink);opacity:.3"/>`;
    out += `<path d="M${x} ${y}c0 0 ${-q} ${-q * 1.1} ${-q} ${-q * 1.9}a${q} ${q} 0 1 1 ${2 * q} 0c0 ${q * 0.8} ${-q} ${q * 1.9} ${-q} ${q * 1.9}z" style="fill:var(--pri);stroke:var(--sf)" stroke-width="2"/><circle cx="${x}" cy="${y - q * 1.9}" r="${q * 0.4}" style="fill:var(--sf)"/>`;
  }
  if (o.me) {
    const [mx, my] = [o.me[0] * w, o.me[1] * h];
    out += `<circle cx="${mx}" cy="${my}" r="${(o.acc || 22) * s}" fill-opacity=".14" stroke-opacity=".35" style="fill:var(--blue);stroke:var(--blue)"/><circle cx="${mx}" cy="${my}" r="${6.5 * s}" stroke-width="2.5" style="fill:var(--blue);stroke:var(--m-halo)"/>`;
  }
  return out + `</svg>`;
}

/* ---------- «фото» дерева: условная заглушка, не реальный снимок ---------- */
function photo(o) {
  const w = o.w, h = o.h, v = o.v || 0;
  const crowns = [['#56704A', '#6E8A5C'], ['#6F7F55', '#8A9A68'], ['#7C8A5A', '#9AA672'], ['#4E6B4F', '#668866']][v % 4];
  const cx = w * (0.5 + ((v % 3) - 1) * 0.06), base = h * 0.86, th = h * (0.5 + (v % 2) * 0.08);
  let s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block">`;
  s += `<rect width="${w}" height="${h * 0.62}" fill="#B9CCD6"/><rect y="${h * 0.62}" width="${w}" height="${h * 0.38}" fill="#CDBF9F"/>`;
  s += `<rect x="0" y="${h * 0.6}" width="${w}" height="${h * 0.05}" fill="#A9B39A"/>`;
  s += `<path d="M${cx - w * .025} ${base}L${cx - w * .012} ${base - th * .55}L${cx + w * .012} ${base - th * .55}L${cx + w * .025} ${base}Z" fill="#5B4636"/>`;
  const R = Math.min(w, h) * (0.2 + (v % 2) * 0.03);
  s += `<ellipse cx="${cx}" cy="${base - th * .72}" rx="${R * 1.15}" ry="${R}" fill="${crowns[0]}"/>`;
  s += `<ellipse cx="${cx - R * .55}" cy="${base - th * .6}" rx="${R * .7}" ry="${R * .6}" fill="${crowns[1]}"/>`;
  s += `<ellipse cx="${cx + R * .6}" cy="${base - th * .62}" rx="${R * .65}" ry="${R * .58}" fill="${crowns[1]}"/>`;
  s += `<ellipse cx="${cx}" cy="${base}" rx="${w * .12}" ry="${h * .02}" fill="#000" fill-opacity=".12"/>`;
  return s + `</svg>`;
}

function expand(src) {
  return src
    .replace(/\[\[i:([a-z]+)(?::(\d+))?(?::([\d.]+))?\]\]/g, (_, n, sz, sw) => icon(n, sz ? +sz : 20, sw ? +sw : 2))
    .replace(/\[\[map:(\{.*?\})\]\]/g, (_, j) => map(JSON.parse(j)))
    .replace(/\[\[photo:(\{.*?\})\]\]/g, (_, j) => photo(JSON.parse(j)));
}
const frag = (f) => expand(fs.readFileSync(path.join(HERE, f), 'utf8'));

/* ---------- концепции (устройство экранов) ---------- */
const CONCEPTS = [
  { id: 'u', name: 'Объединённая', tag: 'Лучшее из четырёх', star: true,
    idea: 'Одна навигация вместо четырёх приложений. «Сегодня» отвечает, что делать; карта показывает всё вокруг; камера всегда в центре нижней панели; любое дерево открывается одним и тем же паспортом — в нём же выполняется задача. Телефон и ПК — разные роли: телефон для поля (камера, GPS, работа без сети), ПК для офиса (точка кликом по карте, фото из файла, выгрузка в Excel).',
    who: 'Все: бригада на телефоне, бригадир и акимат на ПК, горожане по QR.',
    pc: 'Рабочее место = ГИС-раскладка: слева Деревья · Задачи · Фото, справа паспорт. На ПК нет камеры, GPS и офлайн-пакета — дерево вносится кликом по карте, есть экспорт CSV. Публичный сайт отдельно, без входа.',
    from: [['Смена', 'экран «Сегодня», задачи по срочности, шаги задачи'], ['ГИС-панель', 'карта со шторкой, рабочее место на ПК'], ['Сначала камера', 'кнопка «Внести» в центре, подсказка вида от Pl@ntNet'], ['Публичный реестр', 'единый паспорт дерева, QR, сайт для города']],
    rules: ['Одно главное действие на экран — крупная кнопка', 'Дерево везде открывается одинаково — паспортом', 'Номер задачи один и тот же в списке и на карте', 'Камера — одно касание с любого экрана', 'Телефон — поле, ПК — офис: у каждого свои кнопки'],
    pros: ['Ничего не теряется: и инвентаризация, и уход, и публичная часть', 'Пять вкладок вместо разрозненных экранов — легко объяснить бригаде'],
    cons: ['Экранов больше, чем в любой отдельной концепции', 'Делать по частям: «Сегодня» + паспорт → карта → ПК → публичный сайт'],
    screens: { ph1: 'Сегодня', ph2: 'Карта', ph3: 'Внести дерево', ph4: 'Паспорт с задачей', ph5: 'Без сети', dk: 'Рабочее место', dk3: 'Внести с ПК', dk2: 'Сайт для города' },
    notes: { ph1: 'Открыл — видишь задачи и где они. Номера совпадают с картой.', ph2: 'Всё вокруг: фильтр «Задачи» включён, шторка — ближайшие.', ph3: 'Центральная кнопка → снимок → вид подставлен, остались высота и состояние.', ph4: 'Нажал задачу или маркер — паспорт. Задача выполняется прямо здесь, по шагам.', ph5: 'Перед выездом: что скачать и зачем. Каждая часть объяснена простыми словами, «нейросеть» честно названа подсказкой.', dk: 'Те же номера задач, тот же паспорт справа.', dk3: 'Без камеры и GPS: фото из файла, точка кликом по карте, микрорайон и дубли проверяются сразу.', dk2: 'Без входа. QR с таблички открывает тот же паспорт, но без блока задачи.' } },
  { id: 'q', name: 'Смена', tag: 'Очередь работы',
    idea: 'Открывается не картой, а ответом на вопрос «что делать сейчас». Задачи отсортированы по срочности и расстоянию, каждая проводится по шагам: фото «до» → работа → фото «после» → новое состояние.',
    who: 'Бригада в поле и бригадир.',
    pc: 'Диспетчерская: доска задач по срочности, карта задач и подсказки — деревья в плохом состоянии без задачи.',
    pros: ['Ведёт по процессу — меньше пропущенных фото и забытых состояний', 'Сразу видно, сколько осталось до 300'],
    cons: ['Карта уходит на второй план', 'На защите менее эффектно, чем карта'],
    screens: { ph1: 'Смена', ph2: 'Задача по шагам', dk: 'Диспетчерская' } },
  { id: 'g', name: 'ГИС-панель', tag: 'Карта + список + паспорт',
    idea: 'Классическая ГИС: фильтры со счётчиками, список и карта связаны — выбрал строку, дерево подсветилось и открылся паспорт. На телефоне — карта со шторкой списка.',
    who: 'Акимат, озеленители, жюри — все, кто смотрит на фонд целиком.',
    pc: 'Три колонки: фильтры и список, карта со слоями, паспорт выбранного дерева. Поиск по номеру с таблички, выгрузка CSV.',
    pros: ['Всё на одном экране, ничего не спрятано', 'Привычно для госзаказчика, масштабируется на тысячи деревьев'],
    cons: ['На телефоне плотнее остальных', 'Внесение дерева — одна из многих кнопок'],
    screens: { ph1: 'Карта со шторкой', ph2: 'Поиск и список', dk: 'Три колонки' } },
  { id: 'c', name: 'Сначала камера', tag: 'Внести дерево за 2 касания',
    idea: 'Внести 300 деревьев — основная работа пилота, поэтому открывается камера. Пока целишься, уточняется GPS; после снимка Pl@ntNet предлагает вид, остаётся проверить высоту и состояние.',
    who: 'Бригада на этапе инвентаризации.',
    pc: 'Проверка снимков: неуверенные определения вида наверху, подтверждённый вид становится примером для обучения своей модели.',
    pros: ['Самое быстрое внесение деревьев', 'Попутно собирается датасет для своей модели (план из PLAN.md)'],
    cons: ['Уход за деревьями на втором плане', 'Живая камера в браузере капризнее на старых Android'],
    screens: { ph1: 'Видоискатель', ph2: 'Подтверждение', dk: 'Проверка снимков' } },
  { id: 'r', name: 'Публичный реестр', tag: 'Сайт для города + QR',
    idea: 'Публичное лицо проекта. На дереве табличка с QR — горожанин видит паспорт: вид на трёх языках, состояние, историю ухода, может сообщить о проблеме. Инструменты бригады — после входа.',
    who: 'Горожане, жюри, акимат.',
    pc: 'Главная: фонд в цифрах, карта, каталог видов на русском, казахском и латыни, поиск по номеру с таблички.',
    pros: ['Сильнее всего на защите — понятная польза для города', 'QR-таблички продолжают идею «паспорта дерева»'],
    cons: ['Нужны вход для бригады и модерация сообщений', 'Больше всего работы'],
    screens: { ph1: 'Паспорт по QR', ph2: 'Главная', dk: 'Главная' } },
];

/* ---------- стили (внешний вид) ---------- */
const STYLES = [
  { id: 'soft', name: 'Мягкий', desc: 'Спокойный современный интерфейс: мягкие карточки, тонкие линии, зелёный акцент. Безопасный выбор, ничего не отвлекает.',
    traits: ['Шрифт Onest', 'Скругления 14 px', 'Тонкие линии, без теней'], sw: ['#F4F5F1', '#FFFFFF', '#1F5135', '#F2C14E'], font: "'Onest'" },
  { id: 'contrast', name: 'Контраст', desc: 'Для работы на солнце: чёрные рамки 2 px, жёлтая главная кнопка, широкий шрифт заголовков, подписи капсом. Читается даже на ярком свету.',
    traits: ['Unbounded + Golos', 'Рамки 2 px, углы 8 px', 'Чёрный + жёлтый'], sw: ['#FFFFFF', '#0B0B0B', '#FFD400', '#D62F1F'], font: "'Unbounded'" },
  { id: 'night', name: 'Ночь', desc: 'Тёмная тема: карта уходит в фон, маркеры светятся, цифры и подписи моноширинным шрифтом. Эффектно на защите, на солнце читается хуже.',
    traits: ['Manrope + JetBrains Mono', 'Скругления 18 px, свечение', 'Бирюзовый на тёмном'], sw: ['#0D1413', '#151F1D', '#2DD4BF', '#FB7185'], font: "'Manrope'" },
  { id: 'herb', name: 'Гербарий', desc: 'Бумага и засечки: паспорт как музейная этикетка. Тонкие пунктирные линии, почти прямые углы, оливковый и терракота.',
    traits: ['Lora + Golos', 'Углы 4 px, пунктир', 'Олива и терракота'], sw: ['#F3EEE2', '#FBF8F1', '#4F5D2F', '#B5552D'], font: "'Lora'" },
];

const shared = fs.readFileSync(path.join(HERE, 'screens.css'), 'utf8');
const templates = CONCEPTS.flatMap((c) => Object.keys(c.screens).map((k) => `<template id="t-${c.id}-${k}">${frag(`${c.id}-${k}.html`)}</template>`)).join('\n');
const data = JSON.stringify({ concepts: CONCEPTS.map(({ screens, ...c }) => ({ ...c, screens })), styles: STYLES }).replace(/</g, '\\u003c');

const shell = fs.readFileSync(path.join(HERE, 'shell.html'), 'utf8');
const out = shell
  .replace('/*SCREENS_CSS*/', shared)
  .replace('<!--TEMPLATES-->', templates)
  .replace('/*DATA*/', data);
fs.writeFileSync(outFile, out);
console.log('wrote', outFile, (out.length / 1024).toFixed(0) + ' KB');

const ri = process.argv.indexOf('--raw');
if (ri > 0) {
  const rawDir = process.argv[ri + 1];
  const si = process.argv.indexOf('--style');
  const st = si > 0 ? process.argv[si + 1] : 'soft';
  fs.mkdirSync(rawDir, { recursive: true });
  const head = shell.split('<style>')[0].replace(/<title>.*<\/title>/, '');
  for (const c of CONCEPTS) for (const k of Object.keys(c.screens)) {
    const f = `${c.id}-${k}.html`;
    fs.writeFileSync(path.join(rawDir, f), `${head}<style>body{margin:0}${shared}</style></head><body><div class="st-${st}">${frag(f)}</div></body></html>`);
  }
}
