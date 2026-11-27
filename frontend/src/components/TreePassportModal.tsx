import { useState } from "react";
import { Check, CheckCircle2, Copy, Droplets, Image as ImageIcon, MapPin, Pencil, Scissors, Search, Trash2, Trees, X } from "lucide-react";
import {
  apiUrl,
  createCareTask,
  deleteTree,
  isNetworkError,
  updateCareTask,
  updateTree,
  uploadPhoto,
  type TreeUpdatePayload,
} from "../api";
import { addPendingTaskOp } from "../offline/db";
import { makeClientId } from "../offline/tasks";
import { compressImage } from "../utils/image";
import type { CareTask, ConditionType, SpeciesInfo, TaskType, Tree } from "../types";
import { LocationPicker } from "./LocationPicker";
import { districtName, districtOf } from "../districts";

interface TreePassportModalProps {
  tree: Tree;
  isOnline: boolean;
  onClose: () => void;
  onUpdated: (treeId: number) => void;
  /** Дерево удалено — закрыть паспорт и обновить карту */
  onDeleted?: (treeId: number) => void;
  /** Справочник видов для исправления паспорта */
  speciesCatalog?: SpeciesInfo[];
  /** Остальные деревья — показываются на карте при переносе точки */
  otherTrees?: Tree[];
  /** Сервер не ответил, запись ушла в очередь телефона — приложению пора в офлайн */
  onServerUnreachable?: () => void;
}

const QUEUED_NOTICE = "Сохранено в телефоне — отправится само, когда появится связь";

const NO_SPECIES: SpeciesInfo[] = [];
const NO_TREES: Tree[] = [];

const CONDITION_LABELS: Record<string, string> = {
  good: "Хорошее",
  fair: "Среднее",
  poor: "Слабое",
};

const TASK_LABELS: Record<TaskType, string> = {
  watering: "Полив",
  pruning: "Обрезка",
  inspection: "Осмотр",
};

export function TreePassportModal({
  tree,
  isOnline,
  onClose,
  onUpdated,
  onDeleted,
  speciesCatalog = NO_SPECIES,
  otherTrees = NO_TREES,
  onServerUnreachable,
}: TreePassportModalProps) {
  const [taskType, setTaskType] = useState<TaskType>("watering");
  const [taskNotes, setTaskNotes] = useState("");
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Сброс поля выбора файла после сохранения задачи
  const [fileInputKey, setFileInputKey] = useState(0);
  const [copiedCoords, setCopiedCoords] = useState(false);

  // Исправление паспорта
  const [editing, setEditing] = useState(false);
  const [editSpecies, setEditSpecies] = useState(tree.species);
  const [editHeight, setEditHeight] = useState(String(tree.height_m));
  const [editCondition, setEditCondition] = useState<ConditionType>(tree.condition);
  const [editNotes, setEditNotes] = useState(tree.notes || "");
  const [editLat, setEditLat] = useState(tree.latitude);
  const [editLon, setEditLon] = useState(tree.longitude);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Закрытие задачи с результатом
  const [closingTaskId, setClosingTaskId] = useState<number | null>(null);
  const [resultCondition, setResultCondition] = useState<ConditionType>(tree.condition);
  const [afterFile, setAfterFile] = useState<File | null>(null);

  const startEditing = () => {
    setEditSpecies(tree.species);
    setEditHeight(String(tree.height_m));
    setEditCondition(tree.condition);
    setEditNotes(tree.notes || "");
    setEditLat(tree.latitude);
    setEditLon(tree.longitude);
    setConfirmDelete(false);
    setError(null);
    setEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = Number(editHeight);
    if (Number.isNaN(h) || h <= 0 || h > 100) {
      setError("Высота должна быть от 0.1 до 100 м");
      return;
    }
    // Отправляем только то, что действительно изменилось
    const changes: TreeUpdatePayload = {};
    if (editSpecies !== tree.species) changes.species = editSpecies;
    if (h !== tree.height_m) changes.height_m = h;
    if (editCondition !== tree.condition) changes.condition = editCondition;
    if (editNotes.trim() !== (tree.notes || "")) changes.notes = editNotes.trim() || null;
    if (editLat !== tree.latitude || editLon !== tree.longitude) {
      changes.latitude = editLat;
      changes.longitude = editLon;
    }
    if (Object.keys(changes).length === 0) {
      setEditing(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateTree(tree.id, changes);
      setEditing(false);
      onUpdated(tree.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить исправления");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteTree(tree.id);
      onDeleted?.(tree.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить дерево");
      setBusy(false);
    }
  };

  const openCloseTask = (task: CareTask) => {
    setClosingTaskId(task.id);
    setResultCondition(tree.condition);
    setAfterFile(null);
    setError(null);
  };

  const handleCopyCoords = () => {
    const text = `${tree.latitude.toFixed(6)}, ${tree.longitude.toFixed(6)}`;
    navigator.clipboard?.writeText(text);
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 2000);
  };

  const treeRef = {
    tree_id: tree.id > 0 ? tree.id : null,
    tree_client_id: tree.client_id || null,
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    // Один client_id и для запроса, и для очереди: если ответ не дошёл, дубля не будет
    const clientId = makeClientId("task");
    const notes = taskNotes.trim();
    const done = () => {
      setTaskNotes("");
      setBeforeFile(null);
      setFileInputKey((k) => k + 1);
      onUpdated(tree.id);
    };
    try {
      const photo = beforeFile ? await compressImage(beforeFile) : null;
      const queue = async (photoUrl: string | null) => {
        await addPendingTaskOp({
          op_id: clientId,
          kind: "create",
          client_id: clientId,
          ...treeRef,
          task_type: taskType,
          notes,
          photo_url: photoUrl,
          photoBlob: photoUrl ? undefined : photo || undefined,
          created_at: new Date().toISOString(),
        });
        setNotice(QUEUED_NOTICE);
        done();
      };
      // Без сети или дерево само ещё в очереди — задача ждёт в телефоне
      if (!isOnline || tree.id < 0) {
        await queue(null);
        return;
      }
      let photoUrl: string | null = null;
      try {
        if (photo) photoUrl = await uploadPhoto(photo, beforeFile?.name || "before.jpg");
        await createCareTask(tree.id, {
          client_id: clientId,
          task_type: taskType,
          notes: notes || undefined,
          photo_before_url: photoUrl,
        });
        done();
      } catch (err) {
        if (!isNetworkError(err)) throw err;
        await queue(photoUrl);
        onServerUnreachable?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка создания задачи");
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteTask = async (task: CareTask, file?: File | null) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    // Результат ухода обновляет состояние в паспорте
    const treeCondition = resultCondition !== tree.condition ? resultCondition : undefined;
    const done = () => {
      setClosingTaskId(null);
      setAfterFile(null);
      onUpdated(tree.id);
    };
    try {
      const photo = file ? await compressImage(file) : null;
      const queue = async (photoUrl: string | null) => {
        await addPendingTaskOp({
          op_id: makeClientId("close"),
          kind: "complete",
          task_id: task.id > 0 ? task.id : null,
          task_client_id: task.client_id || null,
          ...treeRef,
          tree_condition: treeCondition,
          photo_url: photoUrl,
          photoBlob: photoUrl ? undefined : photo || undefined,
          completed_at: new Date().toISOString(),
        });
        setNotice(QUEUED_NOTICE);
        done();
      };
      // Задача ещё не дошла до сервера — закрытие встаёт в очередь следом за ней
      if (!isOnline || task.id < 0) {
        await queue(null);
        return;
      }
      let photoUrl: string | null = null;
      try {
        if (photo) photoUrl = await uploadPhoto(photo, file?.name || "after.jpg");
        await updateCareTask(task.id, {
          status: "done",
          photo_after_url: photoUrl,
          tree_condition: treeCondition,
        });
        done();
      } catch (err) {
        if (!isNetworkError(err)) throw err;
        await queue(photoUrl);
        onServerUnreachable?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка обновления задачи");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Паспорт дерева"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="badge-row" style={{ marginBottom: 6 }}>
              <span className={`badge badge-${tree.condition}`}>
                {CONDITION_LABELS[tree.condition] || tree.condition}
              </span>
              {tree.is_demo && <span className="badge badge-demo">Демо</span>}
              {tree.id < 0 && <span className="badge badge-offline">Ожидает отправки</span>}
              <span className="muted" style={{ fontSize: 11 }}>
                ID #{tree.id > 0 ? tree.id : "офлайн"}
              </span>
            </div>
            <h2>{tree.species}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={20} />
          </button>
        </div>

        {/* Hero Photo or styled placeholder */}
        {tree.photo_url ? (
          <div className="passport-hero">
            <img
              src={tree.photo_url.startsWith("data:") ? tree.photo_url : apiUrl(tree.photo_url)}
              alt={tree.species}
              className="passport-photo"
            />
          </div>
        ) : (
          <div
            style={{
              padding: "24px 16px",
              background: "#f1f5f9",
              borderRadius: "var(--radius-md)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              color: "var(--color-text-muted)",
              marginBottom: 16,
              fontSize: 13,
            }}
          >
            <Trees size={20} color="var(--color-primary)" />
            <span>Фото дерева ещё не загружено</span>
          </div>
        )}

        {/* Metrics Grid */}
        <div className="passport-grid">
          <div className="passport-metric-card">
            <span className="label">Высота</span>
            <strong>{tree.height_m} м</strong>
          </div>
          <div className="passport-metric-card">
            <span className="label">Состояние</span>
            <strong style={{ color: tree.condition === "good" ? "#059669" : tree.condition === "fair" ? "#d97706" : "#dc2626" }}>
              {CONDITION_LABELS[tree.condition] || tree.condition}
            </strong>
          </div>
          <div className="passport-metric-card" style={{ gridColumn: "span 2" }}>
            <span className="label">Микрорайон</span>
            <strong data-testid="passport-district">{(() => { const d = districtOf(tree.latitude, tree.longitude); return d ? districtName(d) : "Вне границ микрорайонов"; })()}</strong>
          </div>
          <div className="passport-metric-card" style={{ gridColumn: "span 2" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="label">Координаты GPS</span>
              <button
                type="button"
                className="icon-btn"
                style={{ padding: 2 }}
                onClick={handleCopyCoords}
                title="Скопировать координаты"
              >
                {copiedCoords ? <Check size={14} color="#059669" /> : <Copy size={14} />}
              </button>
            </div>
            <strong style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
              <MapPin size={14} color="var(--color-primary)" />
              {tree.latitude.toFixed(5)}, {tree.longitude.toFixed(5)}
            </strong>
          </div>
        </div>

        {tree.notes && <p className="passport-notes">{tree.notes}</p>}

        {/* Исправление и удаление записи */}
        {tree.id > 0 && !editing && (
          <div className="passport-actions">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={startEditing}
              disabled={!isOnline || busy}
              title={isOnline ? "Исправить паспорт" : "Доступно при подключении к сети"}
            >
              <Pencil size={14} /> Исправить
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                className="btn-secondary btn-sm btn-danger"
                onClick={() => setConfirmDelete(true)}
                disabled={!isOnline || busy}
                title={isOnline ? "Удалить ошибочную запись" : "Доступно при подключении к сети"}
              >
                <Trash2 size={14} /> Удалить
              </button>
            ) : (
              <span className="confirm-delete" role="alert">
                Удалить дерево с карты?
                <button type="button" className="btn-secondary btn-sm btn-danger" onClick={handleDelete} disabled={busy}>
                  Да, удалить
                </button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Отмена
                </button>
              </span>
            )}
          </div>
        )}

        {editing && (
          <form className="task-form edit-form" onSubmit={handleSaveEdit} aria-label="Исправить паспорт">
            <h4>Исправить паспорт</h4>
            <label>
              Вид
              <select value={editSpecies} onChange={(e) => setEditSpecies(e.target.value)}>
                {!speciesCatalog.some((s) => s.name_ru === editSpecies) && (
                  <option value={editSpecies}>{editSpecies}</option>
                )}
                {speciesCatalog.map((s) => (
                  <option key={s.id} value={s.name_ru}>
                    {s.name_ru}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                Высота, м
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="100"
                  value={editHeight}
                  onChange={(e) => setEditHeight(e.target.value)}
                  required
                />
              </label>
              <label>
                Состояние
                <select value={editCondition} onChange={(e) => setEditCondition(e.target.value as ConditionType)}>
                  <option value="good">Хорошее</option>
                  <option value="fair">Среднее</option>
                  <option value="poor">Слабое</option>
                </select>
              </label>
            </div>
            <label>
              Заметка
              <textarea rows={2} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} />
            </label>
            <span className="muted" style={{ fontSize: 12 }}>
              Точка: {editLat.toFixed(6)}, {editLon.toFixed(6)}
              {(editLat !== tree.latitude || editLon !== tree.longitude) && " (перенесена)"}
            </span>
            <LocationPicker
              lat={editLat}
              lon={editLon}
              trees={otherTrees}
              onPick={(la, lo) => {
                setEditLat(la);
                setEditLon(lo);
              }}
            />
            {error && <div className="alert-error">{error}</div>}
            <div className="form-row">
              <button type="button" className="btn-secondary" onClick={() => setEditing(false)} disabled={busy}>
                Отмена
              </button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? "Сохранение..." : "Сохранить исправления"}
              </button>
            </div>
          </form>
        )}

        {/* Журнал доступен и без сети, и для дерева, которое само ещё ждёт отправки */}
        {(
          <>
            <hr className="divider" />
            <div className="tasks-header">
              <h3>Журнал ухода и задач</h3>
              <span className="muted" style={{ fontSize: 12 }}>
                {tree.tasks?.length || 0} записей
              </span>
            </div>

            {error && !editing && <div className="alert-error">{error}</div>}
            {notice && (
              <div className="alert-info" role="status">
                {notice}
              </div>
            )}

            <div className="tasks-list">
              {(!tree.tasks || tree.tasks.length === 0) && (
                <div
                  style={{
                    padding: "16px",
                    textAlign: "center",
                    background: "#f8fafc",
                    borderRadius: "var(--radius-md)",
                    border: "1px dashed var(--color-border)",
                  }}
                >
                  <p className="muted" style={{ margin: 0 }}>
                    Нет активных задач ухода
                  </p>
                </div>
              )}
              {tree.tasks?.map((task) => (
                <div key={task.client_id || task.id} className="task-item">
                  <div className="task-top">
                    <span className="task-title">
                      {task.task_type === "watering" && <Droplets size={16} color="#0284c7" />}
                      {task.task_type === "pruning" && <Scissors size={16} color="#d97706" />}
                      {task.task_type === "inspection" && <Search size={16} color="#059669" />}
                      {TASK_LABELS[task.task_type] || task.task_type}
                    </span>
                    <span className="badge-row">
                      {task.pending && <span className="badge badge-offline">Ожидает отправки</span>}
                      <span className={`badge badge-task-${task.status}`}>
                        {task.status === "done" ? "Выполнено" : "В работе"}
                      </span>
                    </span>
                  </div>

                  {task.notes && <p className="task-notes">{task.notes}</p>}
                  {task.pendingPhoto && (
                    <p className="muted" style={{ fontSize: 12, margin: "4px 0 0" }}>
                      📷 Фото в телефоне, загрузится вместе с задачей
                    </p>
                  )}

                  {(task.photo_before_url || task.photo_after_url) && (
                    <div className="task-photos">
                      {task.photo_before_url && (
                        <div className="task-photo-wrap">
                          <img
                            src={apiUrl(task.photo_before_url)}
                            alt="До"
                            className="task-thumb"
                          />
                          <span className="task-photo-label">До</span>
                        </div>
                      )}
                      {task.photo_after_url && (
                        <div className="task-photo-wrap">
                          <img
                            src={apiUrl(task.photo_after_url)}
                            alt="После"
                            className="task-thumb"
                          />
                          <span className="task-photo-label">После</span>
                        </div>
                      )}
                    </div>
                  )}

                  {task.status !== "done" && closingTaskId !== task.id && (
                    <div className="task-actions">
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        disabled={busy}
                        onClick={() => openCloseTask(task)}
                      >
                        <CheckCircle2 size={14} /> Отметить выполненным
                      </button>
                    </div>
                  )}

                  {task.status !== "done" && closingTaskId === task.id && (
                    <div className="task-close-panel">
                      <label>
                        Состояние дерева после ухода
                        <select
                          value={resultCondition}
                          onChange={(e) => setResultCondition(e.target.value as ConditionType)}
                          disabled={busy}
                        >
                          <option value="good">Хорошее</option>
                          <option value="fair">Среднее</option>
                          <option value="poor">Слабое</option>
                        </select>
                      </label>
                      <label className="btn-secondary btn-sm" style={{ cursor: "pointer" }}>
                        <ImageIcon size={14} /> {afterFile ? "Фото выбрано ✓" : "Фото «после»"}
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          disabled={busy}
                          onChange={(e) => setAfterFile(e.target.files?.[0] || null)}
                        />
                      </label>
                      <div className="task-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => setClosingTaskId(null)}
                        >
                          Отмена
                        </button>
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          disabled={busy}
                          onClick={() => handleCompleteTask(task, afterFile)}
                        >
                          <CheckCircle2 size={14} /> {busy ? "Сохранение..." : "Закрыть задачу"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Add Task Form */}
            <form className="task-form" onSubmit={handleAddTask}>
              <h4>Поставить задачу ухода</h4>
              <div className="form-row">
                <select
                  value={taskType}
                  onChange={(e) => setTaskType(e.target.value as TaskType)}
                >
                  <option value="watering">💧 Полив</option>
                  <option value="pruning">✂️ Обрезка</option>
                  <option value="inspection">🔍 Осмотр</option>
                </select>
                <input
                  type="text"
                  placeholder="Комментарий (напр.: полив 20 л)"
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                />
              </div>
              <div className="form-row">
                <label className="file-label" style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
                  Фото «до» (необязательно):
                  <input
                    key={fileInputKey}
                    type="file"
                    accept="image/*"
                    onChange={(e) => setBeforeFile(e.target.files?.[0] || null)}
                    style={{ fontSize: 12, padding: 6 }}
                  />
                </label>
                <button type="submit" className="btn-primary" disabled={busy} style={{ alignSelf: "flex-end" }}>
                  {busy ? "Сохранение..." : "+ Добавить задачу"}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
