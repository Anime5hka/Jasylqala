import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, CheckCircle2, ClipboardList, CloudDownload, Download, Monitor, Plus, Smartphone, Trees, Wifi, WifiOff } from "lucide-react";
import { useDeviceMode, type DeviceMode } from "./device";
import { downloadCsv } from "./utils/csv";
import { fetchSpecies, fetchTasks, fetchTrees, pingServer } from "./api";
import { AddTreeModal } from "./components/AddTreeModal";
import { OfflinePanel } from "./components/OfflinePanel";
import { TreeMap } from "./components/TreeMap";
import { TreePassportModal } from "./components/TreePassportModal";
import {
  getBundleStatus,
  getCachedSpecies,
  getCachedTasks,
  getCachedTrees,
  getPendingTaskOps,
  getPendingTrees,
  saveCachedSpecies,
  saveCachedTasks,
  saveCachedTrees,
  syncPending,
  type SyncResult,
} from "./offline/db";
import { applyPendingConditions, openTaskItems, sameTree, tasksForTree, treeKey } from "./offline/tasks";
import { TasksPanel } from "./components/TasksPanel";
import type { CareTask, OfflineBundleStatus, OfflineTaskOp, SpeciesInfo, Tree } from "./types";
import { pilotStats } from "./pilot";

function syncMessage(res: SyncResult, prefix: string): string | null {
  const parts: string[] = [];
  if (res.synced > 0) parts.push(`${prefix}: ${res.synced}`);
  if (res.rejected > 0) parts.push(`не принято сервером: ${res.rejected} (дерево удалено)`);
  return parts.length ? parts.join(" · ") : null;
}

const SERVER_RETRY_MS = 30000;

const MODE_TOGGLE: Record<DeviceMode, { title: string }> = {
  field: { title: "Режим телефона. Переключить на режим ПК (точка на карте, экспорт)" },
  office: { title: "Режим ПК. Переключить на режим телефона (камера, GPS, офлайн)" },
};

export function App() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [trees, setTrees] = useState<Tree[]>([]);
  const [pendingTrees, setPendingTrees] = useState<Tree[]>([]);
  const [tasks, setTasks] = useState<CareTask[]>([]);
  const [pendingOps, setPendingOps] = useState<OfflineTaskOp[]>([]);
  const [speciesCatalog, setSpeciesCatalog] = useState<SpeciesInfo[]>([]);
  const [selectedSpecies, setSelectedSpecies] = useState("");
  const [selectedCondition, setSelectedCondition] = useState("");
  const [activeTree, setActiveTree] = useState<Tree | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showOfflinePanel, setShowOfflinePanel] = useState(false);
  const [bundleStatus, setBundleStatus] = useState<OfflineBundleStatus>({
    ready: false,
    downloadedAt: null,
    treesCount: 0,
    tilesCount: 0,
  });
  const [toast, setToast] = useState<string | null>(null);
  const [mode, setMode] = useDeviceMode();
  const office = mode === "office";
  const pendingTotal = pendingTrees.length + pendingOps.length;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadPending = useCallback(async () => {
    const pending = await getPendingTrees();
    const mapped: Tree[] = pending.map((p, idx) => ({
      id: -(idx + 1),
      client_id: p.client_id,
      species: p.species,
      height_m: p.height_m,
      condition: p.condition,
      latitude: p.latitude,
      longitude: p.longitude,
      photo_url: p.photoDataUrl || null,
      notes: p.notes || null,
      is_demo: false,
      created_at: p.created_at,
    }));
    setPendingTrees(mapped);
    setPendingOps(await getPendingTaskOps());
  }, []);

  const loadFromCache = useCallback(async () => {
    const [cachedT, cachedS, cachedTasks] = await Promise.all([
      getCachedTrees(),
      getCachedSpecies(),
      getCachedTasks(),
    ]);
    setTrees(cachedT);
    setSpeciesCatalog(cachedS);
    setTasks(cachedTasks);
  }, []);

  const loadData = useCallback(async () => {
    try {
      if (isOnline) {
        // Автоотправка очереди (деревья и задачи) при запуске и обновлении
        const [pending, ops] = await Promise.all([getPendingTrees(), getPendingTaskOps()]);
        if (pending.length + ops.length > 0) {
          const msg = syncMessage(await syncPending(), "Синхронизировано");
          if (msg) showToast(msg);
        }

        const [fc, species] = await Promise.all([fetchTrees(), fetchSpecies()]);
        const list = fc.features.map((f) => f.properties);
        setTrees(list);
        setSpeciesCatalog(species);
        // Журнал ухода не должен ломать загрузку карты, если что-то пошло не так
        const serverTasks = await fetchTasks().catch(() => null);
        if (serverTasks) {
          setTasks(serverTasks);
          await saveCachedTasks(serverTasks);
        } else {
          setTasks(await getCachedTasks());
        }
        await Promise.all([saveCachedTrees(list), saveCachedSpecies(species)]);
      } else {
        await loadFromCache();
      }
    } catch {
      setIsOnline(false);
      await loadFromCache();
    }
    await loadPending();
    setBundleStatus(await getBundleStatus());
  }, [isOnline, loadFromCache, loadPending, showToast]);

  const handleSyncNow = useCallback(async () => {
    const msg = syncMessage(await syncPending(), "Отправлено на сервер");
    if (msg) showToast(msg);
    await loadData();
  }, [loadData, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Сервер не ответил, хотя браузер считает, что сеть есть (Render проснулся не сразу,
  // слабый сигнал). Событие `online` в этом случае не придёт, поэтому проверяем сами:
  // как только сервер ответил — выходим из офлайна, loadData отправит очередь.
  useEffect(() => {
    if (isOnline) return;
    let cancelled = false;
    const check = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if ((await pingServer()) && !cancelled) setIsOnline(true);
    };
    const timer = setInterval(check, SERVER_RETRY_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isOnline]);

  useEffect(() => {
    // Отдельно handleSyncNow не зовём: смена isOnline перезапускает loadData,
    // который сам отправляет очередь (иначе две параллельные отправки).
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const allTrees = useMemo(() => {
    const serverClientIds = new Set(
      trees.map((t) => t.client_id).filter(Boolean)
    );
    const uniquePending = pendingTrees.filter(
      (p) => !p.client_id || !serverClientIds.has(p.client_id)
    );
    return applyPendingConditions([...uniquePending, ...trees], pendingOps);
  }, [pendingTrees, trees, pendingOps]);

  const pilot = useMemo(() => pilotStats(allTrees), [allTrees]);

  // Список работы бригады: открытые задачи по всем деревьям, с учётом очереди телефона
  const openItems = useMemo(() => openTaskItems(allTrees, tasks, pendingOps), [allTrees, tasks, pendingOps]);
  const taskTreeKeys = useMemo(() => new Set(openItems.map(({ tree }) => treeKey(tree))), [openItems]);
  const [showTasks, setShowTasks] = useState(false);
  const [mapFocus, setMapFocus] = useState<{ lat: number; lon: number; seq: number } | null>(null);

  const allVisibleTrees = useMemo(() => {
    return allTrees.filter((t) => {
      if (selectedSpecies && t.species !== selectedSpecies) return false;
      if (selectedCondition && t.condition !== selectedCondition) return false;
      return true;
    });
  }, [allTrees, selectedSpecies, selectedCondition]);

  const handleSelectTree = useCallback((tree: Tree) => setActiveTree(tree), []);

  // Паспорт всегда показывает свежую версию дерева (после отправки офлайн-дерево
  // получает серверный id) и журнал ухода: сервер/кеш плюс очередь телефона.
  const activeView = useMemo(() => {
    if (!activeTree) return null;
    const fresh = allTrees.find((t) => sameTree(t, activeTree)) ?? activeTree;
    return { ...fresh, tasks: tasksForTree(fresh, tasks, pendingOps) };
  }, [activeTree, allTrees, tasks, pendingOps]);

  // Соседи активного дерева — для карты переноса точки
  const otherTrees = useMemo(
    () => (activeView ? allTrees.filter((t) => !sameTree(t, activeView)) : allTrees),
    [allTrees, activeView]
  );

  const handleTreeUpdated = async () => {
    await loadData();
  };

  return (
    <div className={`app-shell mode-${mode}`}>
      {/* Top Header / Control HUD */}
      <header className="topbar">
        <div className="brand" onClick={() => loadData()}>
          <div className="brand-icon-wrap">
            <Trees size={22} />
          </div>
          <div className="brand-info">
            <span className="brand-title">Jasylqala</span>
            <span className="brand-subtitle">Зелёный фонд Актау</span>
          </div>
        </div>

        {/* Filters */}
        <div className="filters">
          <select
            aria-label="Фильтр по виду"
            value={selectedSpecies}
            onChange={(e) => setSelectedSpecies(e.target.value)}
          >
            <option value="">Все виды ({trees.length + pendingTrees.length})</option>
            {speciesCatalog.map((s) => (
              <option key={s.id} value={s.name_ru}>
                {s.name_ru}
              </option>
            ))}
          </select>

          <select
            aria-label="Фильтр по состоянию"
            value={selectedCondition}
            onChange={(e) => setSelectedCondition(e.target.value)}
          >
            <option value="">Все состояния</option>
            <option value="good">🟢 Хорошее</option>
            <option value="fair">🟡 Среднее</option>
            <option value="poor">🔴 Слабое</option>
          </select>
        </div>

        {/* Actions. На телефоне задачи, внесение и офлайн — в нижней панели, в шапке только статус и режим */}
        <div className="topbar-actions">
          <span className={`net-pill ${isOnline ? "online" : "offline"}`} title={isOnline ? "Онлайн" : "Офлайн"}>
            <span className="pulse-dot" />
            {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
            <span className="net-pill-text">{isOnline ? "Онлайн" : "Офлайн"}</span>
          </span>

          {office && (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowTasks(true)}
                title="Открытые задачи по всем деревьям"
              >
                <ClipboardList size={16} />
                <span>Задачи{openItems.length > 0 ? ` (${openItems.length})` : ""}</span>
              </button>

              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  downloadCsv(allTrees);
                  showToast("Таблица деревьев скачана (CSV для Excel)");
                }}
                title="Все паспорта деревьев таблицей для Excel"
              >
                <Download size={16} />
                <span>Экспорт CSV</span>
              </button>

              {/* На ПК офлайн-пакет не нужен — кнопка только для неотправленных записей */}
              {pendingTotal > 0 && (
                <button type="button" className="btn-secondary" onClick={() => setShowOfflinePanel(true)}>
                  <CloudDownload size={16} />
                  <span>Не отправлено ({pendingTotal})</span>
                </button>
              )}

              <button type="button" className="btn-primary" onClick={() => setShowAddModal(true)}>
                <Plus size={16} /> Дерево
              </button>
            </>
          )}

          <button
            type="button"
            className="icon-btn mode-toggle"
            onClick={() => setMode(office ? "field" : "office")}
            title={MODE_TOGGLE[mode].title}
            aria-label={MODE_TOGGLE[mode].title}
          >
            {office ? <Monitor size={18} /> : <Smartphone size={18} />}
          </button>
        </div>
      </header>

      {/* Main Map */}
      <main className="map-wrapper">
        <TreeMap
          trees={allVisibleTrees}
          onSelectTree={handleSelectTree}
          pilot={pilot}
          taskTreeKeys={taskTreeKeys}
          focus={mapFocus}
        />
      </main>

      {/* Телефон: нижняя панель под большой палец, «Внести» по центру */}
      {!office && (
        <nav className="tabbar" aria-label="Действия">
          <button type="button" onClick={() => setShowTasks(true)}>
            <span className="tabbar-icon">
              <ClipboardList size={22} />
              {openItems.length > 0 && <span className="tabbar-badge">{openItems.length}</span>}
            </span>
            Задачи
          </button>
          <button type="button" className="tabbar-main" onClick={() => setShowAddModal(true)} aria-label="Внести дерево">
            <span className="tabbar-main-circle">
              <Camera size={26} />
            </span>
            Внести
          </button>
          <button type="button" onClick={() => setShowOfflinePanel(true)} aria-label="Без сети">
            <span className="tabbar-icon">
              <CloudDownload size={22} />
              {pendingTotal > 0 ? (
                <span className="tabbar-badge warn">{pendingTotal}</span>
              ) : bundleStatus.ready ? (
                <span className="tabbar-badge ok">✓</span>
              ) : null}
            </span>
            Без сети
          </button>
        </nav>
      )}

      {/* Toast notifications */}
      {toast && (
        <div className="toast">
          <CheckCircle2 size={16} color="#4ade80" />
          <span>{toast}</span>
        </div>
      )}

      {/* Tree Passport Details Modal */}
      {activeView && (
        <TreePassportModal
          tree={activeView}
          isOnline={isOnline}
          onClose={() => setActiveTree(null)}
          onUpdated={handleTreeUpdated}
          onServerUnreachable={() => setIsOnline(false)}
          onDeleted={async () => {
            setActiveTree(null);
            await loadData();
            showToast("Дерево удалено с карты");
          }}
          speciesCatalog={speciesCatalog}
          otherTrees={otherTrees}
        />
      )}

      {/* Add Tree Form Modal */}
      {showAddModal && (
        <AddTreeModal
          speciesCatalog={speciesCatalog}
          isOnline={isOnline}
          existingTrees={allTrees}
          office={office}
          onClose={() => setShowAddModal(false)}
          onCreated={async (savedOffline) => {
            setShowAddModal(false);
            // Сохранили в телефон при «онлайне» → сервер недоступен; уходим в офлайн,
            // фоновая проверка вернёт онлайн и отправит очередь, когда сервер ответит
            if (savedOffline) setIsOnline(false);
            await loadData();
            showToast(
              savedOffline
                ? "Дерево сохранено в память телефона (офлайн)"
                : "Паспорт дерева добавлен на карту"
            );
          }}
        />
      )}

      {showTasks && (
        <TasksPanel
          items={openItems}
          office={office}
          onClose={() => setShowTasks(false)}
          onOpenTree={(tree) => {
            setShowTasks(false);
            setMapFocus((prev) => ({ lat: tree.latitude, lon: tree.longitude, seq: (prev?.seq ?? 0) + 1 }));
            setActiveTree(tree);
          }}
        />
      )}

      {/* Offline Management Drawer */}
      {showOfflinePanel && (
        <OfflinePanel
          status={bundleStatus}
          pendingCount={pendingTrees.length}
          pendingTasksCount={pendingOps.length}
          isOnline={isOnline}
          office={office}
          onClose={() => setShowOfflinePanel(false)}
          onStatusChange={(next) => setBundleStatus(next)}
          onSyncNow={handleSyncNow}
        />
      )}
    </div>
  );
}
export default App;
