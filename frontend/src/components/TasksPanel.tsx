import { useMemo, useState } from "react";
import { ClipboardList, Droplets, LocateFixed, MapPin, Scissors, Search, X } from "lucide-react";
import type { OpenTaskItem } from "../offline/tasks";
import { distanceM, isInPilot } from "../pilot";
import { districtOf } from "../districts";
import type { TaskType, Tree } from "../types";
import type { DeviceMode } from "../device";

interface TasksPanelProps {
  items: OpenTaskItem[];
  onClose: () => void;
  /** Открыть паспорт дерева (и показать его на карте) */
  onOpenTree: (tree: Tree) => void;
  /** Для тестов: «сейчас» */
  now?: number;
  /** На ПК нет сортировки «Рядом со мной» — GPS компьютера бесполезен */
  mode?: DeviceMode;
}

const TASK_LABELS: Record<TaskType, string> = {
  watering: "Полив",
  pruning: "Обрезка",
  inspection: "Осмотр",
};

const TASK_ICONS: Record<TaskType, JSX.Element> = {
  watering: <Droplets size={16} color="#0284c7" />,
  pruning: <Scissors size={16} color="#d97706" />,
  inspection: <Search size={16} color="#059669" />,
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function waitingLabel(createdAt: string, now: number): string {
  const days = Math.floor((now - new Date(createdAt).getTime()) / DAY_MS);
  if (!Number.isFinite(days) || days <= 0) return "сегодня";
  if (days === 1) return "вчера";
  return `${days} дн. назад`;
}

function formatDistance(m: number): string {
  return m < 1000 ? `${Math.round(m)} м` : `${(m / 1000).toFixed(1)} км`;
}

type SortMode = "oldest" | "nearest";
type GeoState = { status: "idle" | "locating" | "error"; message?: string } | { status: "ok"; lat: number; lon: number };

export function TasksPanel({ items, onClose, onOpenTree, now = Date.now(), mode = "field" }: TasksPanelProps) {
  const [typeFilter, setTypeFilter] = useState<TaskType | "">("");
  const [pilotOnly, setPilotOnly] = useState(false);
  const [sort, setSort] = useState<SortMode>("oldest");
  const [geo, setGeo] = useState<GeoState>({ status: "idle" });

  const scoped = useMemo(
    () => (pilotOnly ? items.filter(({ tree }) => isInPilot(tree.latitude, tree.longitude)) : items),
    [items, pilotOnly]
  );

  const counts = useMemo(() => {
    const c: Record<TaskType, number> = { watering: 0, pruning: 0, inspection: 0 };
    for (const { task } of scoped) c[task.task_type] = (c[task.task_type] ?? 0) + 1;
    return c;
  }, [scoped]);

  const list = useMemo(() => {
    const filtered = typeFilter ? scoped.filter(({ task }) => task.task_type === typeFilter) : scoped;
    const withDist = filtered.map((item) => ({
      ...item,
      distance: geo.status === "ok" ? distanceM(geo.lat, geo.lon, item.tree.latitude, item.tree.longitude) : null,
    }));
    if (sort === "nearest" && geo.status === "ok") {
      return withDist.sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
    }
    // Давно ждущие — первыми
    return withDist.sort((a, b) => a.task.created_at.localeCompare(b.task.created_at));
  }, [scoped, typeFilter, sort, geo]);

  const sortNearest = () => {
    setSort("nearest");
    if (geo.status === "ok" || geo.status === "locating") return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeo({ status: "error", message: "GPS недоступен на этом устройстве" });
      return;
    }
    setGeo({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      (pos) => setGeo({ status: "ok", lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setGeo({ status: "error", message: "Не удалось определить место — разрешите доступ к геолокации" }),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Задачи бригады" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>Задачи бригады</h2>
            <span className="muted" style={{ fontSize: 13 }}>
              Открытых: {scoped.length}
              {pilotOnly ? " в пилотном квартале" : ""}
            </span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={20} />
          </button>
        </div>

        <div className="chip-row" role="group" aria-label="Тип работы">
          <button
            type="button"
            className={`chip ${typeFilter === "" ? "chip-active" : ""}`}
            aria-pressed={typeFilter === ""}
            onClick={() => setTypeFilter("")}
          >
            Все · {scoped.length}
          </button>
          {(Object.keys(TASK_LABELS) as TaskType[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`chip ${typeFilter === t ? "chip-active" : ""}`}
              aria-pressed={typeFilter === t}
              onClick={() => setTypeFilter(t)}
            >
              {TASK_ICONS[t]} {TASK_LABELS[t]} · {counts[t]}
            </button>
          ))}
        </div>

        <div className="chip-row">
          <button
            type="button"
            className={`chip ${sort === "oldest" ? "chip-active" : ""}`}
            aria-pressed={sort === "oldest"}
            onClick={() => setSort("oldest")}
          >
            Давно ждут
          </button>
          {mode === "field" && (
            <button
              type="button"
              className={`chip ${sort === "nearest" ? "chip-active" : ""}`}
              aria-pressed={sort === "nearest"}
              onClick={sortNearest}
            >
              <LocateFixed size={14} /> {geo.status === "locating" ? "Ищем вас..." : "Рядом со мной"}
            </button>
          )}
          <label className="chip chip-toggle">
            <input type="checkbox" checked={pilotOnly} onChange={(e) => setPilotOnly(e.target.checked)} />
            Только пилотный квартал
          </label>
        </div>
        {geo.status === "error" && sort === "nearest" && (
          <div className="alert-error">{geo.message}</div>
        )}

        {list.length === 0 ? (
          <div className="empty-box">
            <ClipboardList size={20} color="var(--color-primary)" />
            <span>
              {items.length === 0
                ? "Открытых задач нет. Задачи ставятся в паспорте дерева."
                : "По этому фильтру задач нет."}
            </span>
          </div>
        ) : (
          <ul className="work-list" aria-label="Список задач">
            {list.map(({ tree, task, distance }) => (
              <li key={task.client_id || `${task.tree_id}:${task.id}`}>
                <button type="button" className="work-item" onClick={() => onOpenTree(tree)}>
                  <span className="work-item-top">
                    <span className="task-title">
                      {TASK_ICONS[task.task_type]} {TASK_LABELS[task.task_type] || task.task_type}
                    </span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {waitingLabel(task.created_at, now)}
                    </span>
                  </span>
                  <span className="work-item-species">{tree.species}</span>
                  {task.notes && <span className="work-item-notes">{task.notes}</span>}
                  <span className="work-item-meta">
                    <MapPin size={12} />
                    {districtOf(tree.latitude, tree.longitude)?.short ?? "вне микрорайонов"}
                    {distance !== null && ` · ${formatDistance(distance)}`}
                    {tree.condition === "poor" && <span className="badge badge-poor">Слабое</span>}
                    {task.pending && <span className="badge badge-offline">Ожидает отправки</span>}
                    {tree.is_demo && <span className="badge badge-demo">Демо</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
