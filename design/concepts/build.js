// Собирает frontend/public/designs.html из фрагментов экранов в этой папке.
// node design/concepts/build.js frontend/public/designs.html  [--raw <dir>]  (shots.mjs — скриншоты экранов 1:1)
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
// fx/fy — положение на схеме, пересчитано из реальных lat/lon
const TREES = {
  1: { fx: .366, fy: .646, c: 'g', task: true },   // Карагач, 10 мкр, полив
  2: { fx: .517, fy: .750, c: 'g' },               // Лох, Набережная
  3: { fx: .160, fy: .538, c: 'f', task: true },   // Тамариск, 1 мкр, обрезка
  4: { fx: .606, fy: .392, c: 'g' },               // Тополь, 7 мкр
  5: { fx: .400, fy: .304, c: 'p', task: true },   // Ясень, 11 мкр, срочный полив
  6: { fx: .726, fy: .854, c: 'g' },               // Акация, 14 мкр
  7: { fx: .834, fy: .573, c: 'f' },               // Тутовник, 12 мкр
  8: { fx: .240, fy: .173, c: 'g' },               // Карагач, парк Акбота
};

/* ---------- процедурная карта ---------- */
const THEMES = {
  light: { land: '#EDEFE8', block: '#DDE1D5', sea: '#C1D5DC', road: '#FFFFFF', park: '#D2E3C4', pilot: '#1F5135', ink: '#14201A', halo: '#FFFFFF' },
  paper: { land: '#F0EADD', block: '#E2D9C6', sea: '#C9D9D3', road: '#FBF8F1', park: '#D9E1C3', pilot: '#4F5D2F', ink: '#2B2A24', halo: '#FBF8F1' },
};
const COND = { g: '#2F7D4A', f: '#C98A12', p: '#C2412D' };
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function map(o) {
  const w = o.w, h = o.h, T = THEMES[o.theme || 'light'], s = o.ms || 1;
  const r = rng(o.seed || 7);
  const seaX = (y) => w * (0.075 + 0.03 * Math.sin((y / h) * 6.3) + 0.04 * Math.max(0, y / h - 0.75));
  let out = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block">`;
  out += `<rect width="${w}" height="${h}" fill="${T.land}"/>`;
  // кварталы
  const cell = o.cell || 34;
  out += `<g fill="${T.block}">`;
  for (let y = 6; y < h; y += cell) for (let x = 6; x < w; x += cell) {
    if (x < seaX(y) + 14 || r() < 0.28) continue;
    const bw = 10 + r() * (cell - 16), bh = 10 + r() * (cell - 16);
    out += `<rect x="${(x + r() * 4).toFixed(1)}" y="${(y + r() * 4).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2"/>`;
  }
  out += `</g>`;
  // море
  let d = `M0 0H${seaX(0).toFixed(1)}`;
  for (let i = 1; i <= 24; i++) { const y = (h * i) / 24; d += `L${seaX(y).toFixed(1)} ${y.toFixed(1)}`; }
  out += `<path d="${d}H0Z" fill="${T.sea}"/>`;
  // дороги
  const k = Math.max(0.7, Math.min(w, h) / 420);
  const R = [[.30, 0, .62, 1, 10], [0, .45, 1, .22, 9], [0, .80, 1, .60, 8], [.15, .12, 1, .05, 5], [.78, 0, .92, 1, 5], [.1, .6, 1, .45, 4], [.12, .93, 1, .86, 4], [.52, 0, .44, 1, 4]];
  out += `<g stroke="${T.road}" fill="none" stroke-linecap="round">`;
  for (const [a, b, c2, e, sw] of R) out += `<path d="M${a * w} ${b * h}L${c2 * w} ${e * h}" stroke-width="${(sw * k).toFixed(1)}"/>`;
  out += `</g>`;
  // пилотный квартал (10 мкр)
  const P = [[.30, .60], [.41, .56], [.46, .67], [.36, .73]].map(([x, y]) => `${(x * w).toFixed(1)},${(y * h).toFixed(1)}`).join(' ');
  out += `<polygon points="${P}" fill="${T.park}" stroke="${T.pilot}" stroke-width="${1.6 * k}" stroke-dasharray="${5 * k} ${3.5 * k}"/>`;
  if (o.pilotLabel) out += `<text x="${.40 * w}" y="${.775 * h}" font-family="Onest, sans-serif" font-size="${11 * Math.min(k, 1.15)}" font-weight="700" fill="${T.pilot}" text-anchor="middle" stroke="${T.land}" stroke-width="3" paint-order="stroke">Пилот · 10 мкр</text>`;
  const P2 = (id) => [TREES[id].fx * w, TREES[id].fy * h];
  // маршрут
  if (o.me && o.route) {
    const [mx, my] = [o.me[0] * w, o.me[1] * h], [tx, ty] = P2(o.route);
    out += `<path d="M${mx} ${my}L${tx} ${ty}" stroke="#2563EB" stroke-width="${3 * s}" stroke-dasharray="${2 * s} ${6 * s}" stroke-linecap="round"/>`;
  }
  // деревья
  const only = o.only ? new Set(o.only) : null;
  for (const id of Object.keys(TREES)) {
    if (only && !only.has(+id)) continue;
    const t = TREES[id]; const [x, y] = P2(id); const col = COND[t.c];
    if (+id === o.sel) out += `<circle cx="${x}" cy="${y}" r="${20 * s}" fill="${T.pilot}" fill-opacity=".16" stroke="${T.pilot}" stroke-width="2"/>`;
    if (t.task && o.tasks !== false) out += `<circle cx="${x}" cy="${y}" r="${13 * s}" fill="none" stroke="${T.ink}" stroke-width="1.6"/>`;
    if (t.c === 'g') out += `<circle cx="${x}" cy="${y}" r="${7.5 * s}" fill="${col}" stroke="${T.halo}" stroke-width="2.5"/>`;
    if (t.c === 'f') out += `<circle cx="${x}" cy="${y}" r="${7.5 * s}" fill="${T.halo}" stroke="${T.halo}" stroke-width="2.5"/><circle cx="${x}" cy="${y}" r="${5 * s}" fill="${T.halo}" stroke="${col}" stroke-width="${3.6 * s}"/>`;
    if (t.c === 'p') { const q = 7.5 * s; out += `<rect x="${x - q}" y="${y - q}" width="${2 * q}" height="${2 * q}" fill="${col}" stroke="${T.halo}" stroke-width="2.5" transform="rotate(45 ${x} ${y})"/>`; }
    if (o.nums && o.nums[id]) out += `<g><circle cx="${x + 12 * s}" cy="${y - 12 * s}" r="${8 * s}" fill="${T.ink}"/><text x="${x + 12 * s}" y="${y - 12 * s + 3.6 * s}" font-family="Onest, sans-serif" font-size="${10 * s}" font-weight="700" fill="#fff" text-anchor="middle">${o.nums[id]}</text></g>`;
  }
  // я
  if (o.me) {
    const [mx, my] = [o.me[0] * w, o.me[1] * h];
    out += `<circle cx="${mx}" cy="${my}" r="${(o.acc || 22) * s}" fill="#2563EB" fill-opacity=".14" stroke="#2563EB" stroke-opacity=".35"/><circle cx="${mx}" cy="${my}" r="${6.5 * s}" fill="#2563EB" stroke="#fff" stroke-width="2.5"/>`;
  }
  return out + `</svg>`;
}

/* ---------- «фото» дерева: условная заглушка, не реальный снимок ---------- */
function photo(o) {
  const w = o.w, h = o.h, v = o.v || 0;
  const crowns = [['#56704A', '#6E8A5C'], ['#6F7F55', '#8A9A68'], ['#7C8A5A', '#9AA672'], ['#4E6B4F', '#668866']][v % 4];
  const cx = w * (0.5 + ((v % 3) - 1) * 0.06), base = h * 0.86, th = h * (0.5 + (v % 2) * 0.08);
  let s = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true" style="display:block">`;
  s += `<rect width="${w}" height="${h * 0.62}" fill="${o.dark ? '#6F8796' : '#B9CCD6'}"/><rect y="${h * 0.62}" width="${w}" height="${h * 0.38}" fill="${o.dark ? '#7D7462' : '#CDBF9F'}"/>`;
  s += `<rect x="0" y="${h * 0.6}" width="${w}" height="${h * 0.05}" fill="${o.dark ? '#5F6A5C' : '#A9B39A'}"/>`;
  s += `<path d="M${cx - w * .025} ${base}L${cx - w * .012} ${base - th * .55}L${cx + w * .012} ${base - th * .55}L${cx + w * .025} ${base}Z" fill="#5B4636"/>`;
  const R = Math.min(w, h) * (0.2 + (v % 2) * 0.03);
  s += `<ellipse cx="${cx}" cy="${base - th * .72}" rx="${R * 1.15}" ry="${R}" fill="${crowns[0]}"/>`;
  s += `<ellipse cx="${cx - R * .55}" cy="${base - th * .6}" rx="${R * .7}" ry="${R * .6}" fill="${crowns[1]}"/>`;
  s += `<ellipse cx="${cx + R * .6}" cy="${base - th * .62}" rx="${R * .65}" ry="${R * .58}" fill="${crowns[1]}"/>`;
  s += `<ellipse cx="${cx}" cy="${base}" rx="${w * .12}" ry="${h * .02}" fill="#000" fill-opacity=".12"/>`;
  return s + `</svg>`;
}

/* ---------- подстановка токенов во фрагментах ---------- */
function expand(src) {
  return src
    .replace(/\[\[i:([a-z]+)(?::(\d+))?(?::([\d.]+))?\]\]/g, (_, n, sz, sw) => icon(n, sz ? +sz : 20, sw ? +sw : 2))
    .replace(/\[\[map:(\{.*?\})\]\]/g, (_, j) => map(JSON.parse(j)))
    .replace(/\[\[photo:(\{.*?\})\]\]/g, (_, j) => photo(JSON.parse(j)));
}
const frag = (f) => {
  const p = path.join(HERE, f);
  if (!fs.existsSync(p)) return `<div class="scr ${f.includes('-dk') ? 'dk' : 'ph'}" style="display:flex;align-items:center;justify-content:center">нет ${f}</div>`;
  return expand(fs.readFileSync(p, 'utf8'));
};

/* ---------- концепции ---------- */
const C = [
  { id: 'q', name: 'Смена', tag: 'Очередь работы',
    idea: 'Приложение открывается не картой, а ответом на вопрос «что делать сейчас». Задачи отсортированы по срочности и расстоянию, каждая проводится по шагам: фото «до» → работа → фото «после» → новое состояние.',
    who: 'Бригада в поле и бригадир.',
    pc: 'Диспетчерская: доска задач по срочности, карта задач и подсказки — деревья в плохом состоянии, на которые ещё нет задачи.',
    pros: ['Ведёт по процессу — меньше пропущенных фото и забытых состояний', 'Сразу видно, сколько осталось до 300'],
    cons: ['Карта уходит на второй план', 'На защите выглядит менее эффектно, чем карта'],
    screens: [['q-ph1.html', 'Телефон · Смена'], ['q-ph2.html', 'Телефон · Задача по шагам']], desk: 'q-dk.html' },
  { id: 'g', name: 'ГИС-панель', tag: 'Карта + список + паспорт',
    idea: 'Классическая ГИС: фильтры со счётчиками, список деревьев и карта связаны — выбрал строку, дерево подсветилось на карте и открылся паспорт. На телефоне это карта со шторкой списка в три положения.',
    who: 'Акимат, озеленители, жюри — все, кто смотрит на фонд целиком.',
    pc: 'Три колонки: фильтры и список, карта со слоями, паспорт выбранного дерева. Поиск по номеру с таблички, выгрузка CSV.',
    pros: ['Всё на одном экране, ничего не спрятано', 'Знакомый для госзаказчика формат, хорошо масштабируется на тысячи деревьев'],
    cons: ['На телефоне плотнее и сложнее, чем остальные', 'Внесение дерева — одна из многих кнопок, а не главный сценарий'],
    screens: [['g-ph1.html', 'Телефон · Карта со шторкой'], ['g-ph2.html', 'Телефон · Поиск и список']], desk: 'g-dk.html' },
  { id: 'c', name: 'Сначала камера', tag: 'Внести дерево за 2 касания',
    idea: 'Внести 300 деревьев — основная работа пилота, поэтому приложение открывается камерой. Пока целишься, уточняется GPS; после снимка Pl@ntNet предлагает вид, остаётся проверить высоту и состояние и нажать «Сохранить и следующее».',
    who: 'Бригада на этапе инвентаризации.',
    pc: 'Проверка снимков: сетка всех фото, неуверенные определения вида наверху, подтверждённый вид сразу становится примером для обучения своей модели.',
    pros: ['Самое быстрое внесение деревьев', 'Попутно собирается проверенный датасет для своей модели (план из PLAN.md)'],
    cons: ['Уход за деревьями уходит на второй план', 'Живая камера в браузере (getUserMedia) капризнее на старых Android, чем обычный выбор фото'],
    screens: [['c-ph1.html', 'Телефон · Видоискатель'], ['c-ph2.html', 'Телефон · Подтверждение']], desk: 'c-dk.html' },
  { id: 'r', name: 'Публичный реестр', tag: 'Сайт для города + QR',
    idea: 'Публичное лицо проекта. На дереве табличка с QR — горожанин сканирует и видит паспорт: вид на трёх языках, состояние, историю ухода, может сообщить о проблеме. Рабочие инструменты бригады — после входа.',
    who: 'Горожане, жюри, акимат.',
    pc: 'Главная: фонд в цифрах, карта, каталог видов на русском, казахском и латыни, поиск по номеру с таблички.',
    pros: ['Сильнее всего на защите — понятная польза для города', 'QR-таблички — естественное продолжение «паспорта дерева»'],
    cons: ['Нужны вход для бригады и модерация сообщений от горожан', 'Больше всего работы'],
    screens: [['r-ph1.html', 'Телефон · Паспорт по QR'], ['r-ph2.html', 'Телефон · Главная']], desk: 'r-dk.html' },
];

const li = (xs) => xs.map((x) => `<li>${x}</li>`).join('');
const shared = fs.readFileSync(path.join(HERE, 'screens.css'), 'utf8');
const body = C.map((c, i) => `
<article class="concept" data-v="${c.id}" aria-labelledby="h-${c.id}">
  <div class="info">
    <div class="num">${i + 1} / 4 · ${c.tag}</div>
    <h2 id="h-${c.id}"><a href="#${c.id}">${c.name}</a></h2>
    <p class="idea">${c.idea}</p>
    <dl class="meta"><dt>Для кого</dt><dd>${c.who}</dd><dt>На ПК</dt><dd>${c.pc}</dd></dl>
    <div class="pc"><div><h3>Плюсы</h3><ul>${li(c.pros)}</ul></div><div><h3>Минусы</h3><ul>${li(c.cons)}</ul></div></div>
    <a class="more" href="#${c.id}">Открыть концепцию →</a>
  </div>
  <figure class="frame desk"><div class="fit"><div class="shot" inert>${frag(c.desk)}</div></div><figcaption>ПК · 1440 × 900</figcaption></figure>
  <div class="phones">${c.screens.map(([f, cap], k) => `
    <figure class="frame ph${k + 1}"><div class="fit"><div class="shot" inert>${frag(f)}</div></div><figcaption>${cap}</figcaption></figure>`).join('')}
  </div>
</article>`).join('');

const shell = fs.readFileSync(path.join(HERE, 'shell.html'), 'utf8');
const out = shell
  .replace('/*SCREENS_CSS*/', shared)
  .replace('<!--NAV-->', C.map((c, i) => `<a href="#${c.id}" data-go="${c.id}">${i + 1}. ${c.name}</a>`).join(''))
  .replace('<!--BODY-->', body);
fs.writeFileSync(outFile, out);
console.log('wrote', outFile, (out.length / 1024).toFixed(0) + ' KB');

// --raw <dir>: каждый экран отдельной страницей 1:1 (для проверки скриншотами)
const ri = process.argv.indexOf('--raw');
if (ri > 0) {
  const rawDir = process.argv[ri + 1];
  fs.mkdirSync(rawDir, { recursive: true });
  const head = shell.split('<style>')[0].replace(/<title>.*<\/title>/, '');
  for (const c of C) for (const f of [c.desk, ...c.screens.map((s) => s[0])]) {
    fs.writeFileSync(path.join(rawDir, f), `${head}<style>body{margin:0}${shared}</style></head><body>${frag(f)}</body></html>`);
  }
}
