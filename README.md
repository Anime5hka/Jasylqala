# Jasylqala — Зелёный фонд города

> **Проект 02 · IntelX (Актау)** — «Цифровые сервисы для Мангистау»  
> Электронный паспорт для каждого дерева города, интерактивная карта, PWA с офлайн-режимом и определение вида дерева по фото.

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![PostGIS](https://img.shields.io/badge/PostGIS-3.4+-336791?logo=postgresql&logoColor=white)](https://postgis.net)
[![React](https://img.shields.io/badge/React-18+-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PWA](https://img.shields.io/badge/PWA-Ready-15803d?logo=pwa&logoColor=white)](https://web.dev/progressive-web-apps/)
[![Render](https://img.shields.io/badge/Deploy-Render-46E3B7?logo=render&logoColor=black)](https://render.com)

**Сайт:** https://jasylqala.onrender.com · **API:** https://jasylqala-api.onrender.com  
Задание — [CASE_02.md](./CASE_02.md), текущий план и состояние работ — [PLAN.md](./PLAN.md).  
**Макеты нового дизайна:** https://jasylqala.onrender.com/designs.html — 5 концепций × 4 стиля, на телефоне и ПК.

---

## Возможности

- **Карта деревьев города:** интерактивная карта Актау на MapLibre с цветом по состоянию (хорошее, среднее, слабое).
- **Электронный паспорт дерева:** вид (на русском, казахском и латыни), высота, GPS-координаты, фото, заметки, пометка `Демо` для учебных данных. Паспорт можно исправить или удалить.
- **Точные координаты в поле:** GPS уточняется около 20 секунд и берёт самый точный замер; без координат сохранить нельзя. Метку можно поправить на маленькой карте, рядом показываются уже внесённые деревья, чтобы не завести дубль.
- **Пилотный квартал:** граница 10 микрорайона на карте и счётчик «N / 300» к цели пилота.
- **Микрорайоны города:** на карте границы и номера 69 микрорайонов и массивов Актау из OpenStreetMap. Микрорайон дерева определяется по координатам (без интернета) и показывается в паспорте, в списке задач и при внесении дерева.
- **Определение вида по фото:** фото отправляется через сервер в [Pl@ntNet](https://my.plantnet.org); из ответа остаются только виды справочника, показываются до трёх вариантов с процентами. Вид подставляется в форму сам, только если Pl@ntNet уверен хотя бы на 50 %, и не перезаписывает выбор человека. Без интернета показывается грубая оценка по цвету с подписью «предварительная» — она в форму ничего не подставляет.
- **Работа без интернета (PWA):**
  - Приложение ставится на главный экран телефона; база деревьев, оценка вида и карта района скачиваются отдельными кнопками в панели «Офлайн-режим».
  - Без связи дерево с фото сохраняется в памяти телефона (`IndexedDB`).
  - При появлении сети очередь отправляется сама, **без дубликатов**. Если сервер не ответил или спит, данные не теряются.
- **Задачи на уход:** полив, обрезка, осмотр; фото «до» и «после»; при закрытии задачи можно обновить состояние дерева в паспорте.

---

## Справочник видов Мангистау

1. **Карагач (Вяз приземистый)** — *Ulmus pumila* (Қарағаш)
2. **Лох узколистный (Джида)** — *Elaeagnus angustifolia* (Жиде)
3. **Тамариск (Гребенщик)** — *Tamarix ramosissima* (Жыңғыл)
4. **Тополь серебристый** — *Populus alba* (Ақ терек)
5. **Ясень пенсильванский** — *Fraxinus pennsylvanica* (Шаған)
6. **Акация белая (Робиния)** — *Robinia pseudoacacia* (Ақ қараған)
7. **Тутовник (Шелковица)** — *Morus alba* (Тұт ағашы)

Ответ Pl@ntNet сопоставляется со справочником по роду: например, «вяз малый» засчитывается карагачу.
Если Pl@ntNet уверен, что на фото вид не из справочника, форма показывает его латинское название.

**Своей нейросети пока нет.** План: снять 300 деревьев пилота с проверенным видом и дообучить на них
лёгкую модель, которая будет работать в телефоне без интернета (см. раздел 4 в [PLAN.md](./PLAN.md)).

---

## Архитектура и стек

```
jasylqala/
├── backend/                  # FastAPI сервис (Python 3.12)
│   ├── app/
│   │   ├── main.py           # REST API (GeoJSON, офлайн-синк, задачи, распознавание)
│   │   ├── models.py         # SQLAlchemy модели (Tree, CareTask)
│   │   ├── database.py       # PostgreSQL/PostGIS или SQLite
│   │   ├── pilot.py          # Граница пилотного квартала и прогресс к 300
│   │   ├── seed.py           # 8 демо-деревьев Актау (помечены «Демо»)
│   │   └── services/
│   │       ├── plantnet.py   # Определение вида через Pl@ntNet
│   │       ├── ml_predictor.py  # Запасная оценка по цвету
│   │       └── storage.py    # Проверка фото, загрузка в Supabase Storage
│   └── tests/                # pytest
├── scripts/fetch-districts.mjs  # Выгрузка границ микрорайонов из OpenStreetMap
├── design/concepts/          # Макеты редизайна → frontend/public/designs.html (см. PLAN.md, раздел 7)
├── frontend/                 # PWA (React + Vite + TypeScript)
│   ├── src/
│   │   ├── components/       # TreeMap, AddTreeModal, LocationPicker, TreePassportModal, OfflinePanel
│   │   ├── offline/          # IndexedDB, офлайн-карта, оценка по цвету без сети
│   │   ├── pilot.ts          # Копия границы квартала (тест сверяет с backend)
│   │   ├── districts.ts      # Микрорайоны Актау: определение по точке, подписи на карте
│   │   ├── data/aktau-districts.json  # Границы микрорайонов из OSM (scripts/fetch-districts.mjs)
│   │   └── utils/image.ts    # Сжатие фото до 1600px перед отправкой
│   └── public/
│       ├── models/           # Параметры офлайн-оценки по цвету
│       └── designs.html      # Страница сравнения макетов (генерируется, руками не править)
├── Dockerfile                # Образ backend для Render
├── docker-compose.yml        # Локальный стек (PostGIS + backend)
├── render.yaml               # Описание сервисов Render
├── PLAN.md                   # Что сделано, что не проверено, что дальше
└── TESTS.md                  # Ручные сценарии проверки
```

---

## Быстрый запуск локально

### Вариант 1 · Через Docker Compose (с настоящим PostGIS)

```powershell
docker compose up --build
```
- Backend: `http://localhost:8000` (Swagger UI: `http://localhost:8000/docs`).
- PostGIS — на порту `5432`.

Frontend в отдельном терминале:
```powershell
cd frontend
npm install
npm run dev
```
Откройте `http://localhost:5173`.

### Вариант 2 · Без Docker (SQLite + локальный venv)

**Терминал 1 (backend):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

**Терминал 2 (frontend):**
```powershell
cd frontend
npm install
npm run dev
```

Настройки backend берутся из `backend/.env` (образец — [.env.example](./.env.example)).
Без `DATABASE_URL` используется локальный SQLite, без `PLANTNET_API_KEY` — оценка по цвету.

> ⚠️ Если в `backend/.env` указан `DATABASE_URL` боевой базы Supabase, локальный backend пишет в боевые данные.

Service worker в `npm run dev` выключен. Офлайн-режим проверяйте через `npm run build && npm run preview`.

---

## Деплой на Render + Supabase

Сейчас работают два сервиса Render, созданные вручную (не через Blueprint):

| Сервис | Тип | Что это |
|---|---|---|
| `Jasylqala` | Static Site | frontend, https://jasylqala.onrender.com |
| `Jasylqala-api` | Web Service, Docker | backend, https://jasylqala-api.onrender.com |

Оба на бесплатном тарифе: api засыпает без запросов, первый ответ после сна идёт 30–60 секунд.
Supabase (база с PostGIS и фото) — тоже бесплатный тариф.

### 1. Supabase (база + фото)
1. Создайте проект на [supabase.com](https://supabase.com).
2. В **Database → Extensions** включите `postgis`.
3. В **Storage** создайте публичный бакет `tree-photos` (**Public bucket: ON**).
4. Скопируйте: строку подключения к базе, Project URL и секретный ключ (`service_role` или `sb_secret_...`).

### 2. Ключ Pl@ntNet
Зарегистрируйтесь на [my.plantnet.org](https://my.plantnet.org) и создайте API-ключ.
Ключ хранится только на сервере; во frontend его класть нельзя.

### 3. Сервис `Jasylqala-api`

**Settings → Build & Deploy:** ветка `main`, Dockerfile Path `./Dockerfile`, Build Context `.`,
Health Check Path `/health`, **Auto-Deploy: On Commit**.

**Environment:**

| Переменная | Значение | Обязательна |
|---|---|---|
| `DATABASE_URL` | `postgresql+psycopg://postgres:[ПАРОЛЬ]@db.[ID].supabase.co:5432/postgres` | Да — без неё данные пропадают при деплое |
| `SUPABASE_URL` | `https://[ID].supabase.co` | Да, для фото |
| `SUPABASE_KEY` | секретный ключ Supabase | Да, для фото |
| `PLANTNET_API_KEY` | ключ Pl@ntNet | Да, для распознавания |
| `SUPABASE_BUCKET` | `tree-photos` | Нет, это значение по умолчанию |
| `CORS_ORIGINS` | адрес сайта | Нет, адреса `*.onrender.com` разрешены в коде |

`DATABASE_URL` должен начинаться с `postgresql+psycopg://`. Символы `#` и `%` в пароле записываются как `%23` и `%25`.

### 4. Сервис `Jasylqala` (frontend)
Build Command: `cd frontend && npm install && npm run build`, Publish Directory: `frontend/dist`,
правило Rewrite `/*` → `/index.html`. Переменная `VITE_API_URL` = `https://jasylqala-api.onrender.com`.

### Проверка после деплоя
- https://jasylqala-api.onrender.com/health → `{"status":"ok"}`
- https://jasylqala-api.onrender.com/api/predict-species/status → `{"plantnet_configured":true}` (сам ключ не показывается)
- Frontend и backend должны быть собраны с одного коммита. Автодеплой api уже не срабатывал — если новый адрес API отвечает 404, нажмите **Manual Deploy → Deploy latest commit**.

---

## Тестирование

### Автоматические тесты
```powershell
# Backend (35 тестов)
cd backend
.\.venv\Scripts\python -m pytest -q

# Frontend: типы, тесты (26), сборка PWA
cd frontend
npx tsc -b
npx vitest run
npm run build
```

Сценарии ручной проверки (включая авиарежим на телефоне) — в [TESTS.md](./TESTS.md),
список того, что ещё не проверено в поле, — в разделе 3 [PLAN.md](./PLAN.md).

---

## Соответствие правилам проекта

1. **Пометка «Демо»:** все учебные деревья имеют `is_demo=True` и бейдж в карточке; в счётчик пилота они не входят.
2. **Конфиденциальность:** проект не собирает персональные данные граждан. Фото уходят в Pl@ntNet только для распознавания вида.
3. **Безопасность:** фото сжимаются и проверяются по формату и размеру; ключи Supabase и Pl@ntNet хранятся только на сервере; CORS ограничен адресами Render.
4. **Доступ:** пока записывать данные может любой, у кого есть ссылка. Код доступа для сотрудников — в планах.
