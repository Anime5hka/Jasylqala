import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  CareTask,
  OfflineBundleStatus,
  OfflinePendingTree,
  OfflineTaskCompleteOp,
  OfflineTaskCreateOp,
  OfflineTaskOp,
  SpeciesInfo,
  Tree,
} from "../types";
import { UPLOAD_TIMEOUT_MS, apiUrl, fetchWithTimeout, isNetworkError, uploadPhoto } from "../api";

interface JasylqalaDB extends DBSchema {
  pendingTrees: {
    key: string;
    value: OfflinePendingTree;
  };
  cachedTrees: {
    key: number;
    value: Tree;
  };
  cachedSpecies: {
    key: string;
    value: SpeciesInfo;
  };
  meta: {
    key: string;
    value: OfflineBundleStatus;
  };
  /** Задачи, поставленные и закрытые без сети */
  pendingTaskOps: {
    key: string;
    value: OfflineTaskOp;
  };
  /** Журнал ухода с сервера — чтобы видеть открытые задачи без сети */
  cachedTasks: {
    key: number;
    value: CareTask;
  };
}

let dbPromise: Promise<IDBPDatabase<JasylqalaDB>> | null = null;

function getDb(): Promise<IDBPDatabase<JasylqalaDB>> {
  if (!dbPromise) {
    // Версия 2: очередь задач и кеш журнала ухода. Старые хранилища не трогаем —
    // деревья, ждущие отправки, переживают обновление приложения.
    dbPromise = openDB<JasylqalaDB>("jasylqala-offline", 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("pendingTrees")) {
          db.createObjectStore("pendingTrees", { keyPath: "client_id" });
        }
        if (!db.objectStoreNames.contains("cachedTrees")) {
          db.createObjectStore("cachedTrees", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("cachedSpecies")) {
          db.createObjectStore("cachedSpecies", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta");
        }
        if (!db.objectStoreNames.contains("pendingTaskOps")) {
          db.createObjectStore("pendingTaskOps", { keyPath: "op_id" });
        }
        if (!db.objectStoreNames.contains("cachedTasks")) {
          db.createObjectStore("cachedTasks", { keyPath: "id" });
        }
      },
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export async function addPendingTree(item: OfflinePendingTree): Promise<void> {
  const db = await getDb();
  await db.put("pendingTrees", item);
}

export async function getPendingTrees(): Promise<OfflinePendingTree[]> {
  const db = await getDb();
  return db.getAll("pendingTrees");
}

export async function removePendingTree(clientId: string): Promise<void> {
  const db = await getDb();
  await db.delete("pendingTrees", clientId);
}

export async function addPendingTaskOp(op: OfflineTaskOp): Promise<void> {
  const db = await getDb();
  await db.put("pendingTaskOps", op);
}

export async function getPendingTaskOps(): Promise<OfflineTaskOp[]> {
  const db = await getDb();
  const ops = await db.getAll("pendingTaskOps");
  // Порядок важен: задача создаётся раньше, чем закрывается
  const time = (op: OfflineTaskOp) => (op.kind === "create" ? op.created_at : op.completed_at);
  return ops.sort((a, b) => time(a).localeCompare(time(b)));
}

export async function removePendingTaskOp(opId: string): Promise<void> {
  const db = await getDb();
  await db.delete("pendingTaskOps", opId);
}

async function replaceStore<K extends "cachedTrees" | "cachedSpecies" | "cachedTasks">(
  storeName: K,
  items: Array<JasylqalaDB[K]["value"]>
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(storeName, "readwrite");
  await tx.store.clear();
  for (const item of items) await tx.store.put(item);
  await tx.done;
}

export const saveCachedTrees = (trees: Tree[]) => replaceStore("cachedTrees", trees);
export const getCachedTrees = async (): Promise<Tree[]> => (await getDb()).getAll("cachedTrees");
export const saveCachedSpecies = (species: SpeciesInfo[]) => replaceStore("cachedSpecies", species);
export const getCachedSpecies = async (): Promise<SpeciesInfo[]> => (await getDb()).getAll("cachedSpecies");
export const saveCachedTasks = (tasks: CareTask[]) => replaceStore("cachedTasks", tasks);
export const getCachedTasks = async (): Promise<CareTask[]> => (await getDb()).getAll("cachedTasks");

export async function getBundleStatus(): Promise<OfflineBundleStatus> {
  const db = await getDb();
  const val = await db.get("meta", "bundle_status");
  return (
    val || {
      ready: false,
      downloadedAt: null,
      treesCount: 0,
      tilesCount: 0,
    }
  );
}

export async function setBundleStatus(status: OfflineBundleStatus): Promise<void> {
  const db = await getDb();
  await db.put("meta", status, "bundle_status");
}

export interface SyncResult {
  /** Отправлено деревьев и операций с задачами */
  synced: number;
  /** Не ушло сейчас, осталось в очереди */
  failed: number;
  /** Сервер отклонил (дерево удалено и т.п.) — убрано из очереди */
  rejected: number;
}

interface ItemResult {
  client_id: string;
  status: "created" | "duplicate" | "updated" | "rejected";
}

let syncInFlight: Promise<SyncResult> | null = null;

/**
 * Отправляет офлайн-очередь (деревья и задачи) на сервер одним пакетом.
 * Повторный вызов во время отправки возвращает тот же промис —
 * иначе событие `online` и перезагрузка данных запускают две отправки
 * и фото загружаются дважды.
 */
export function syncPending(): Promise<SyncResult> {
  if (!syncInFlight) {
    syncInFlight = doSync().finally(() => {
      syncInFlight = null;
    });
  }
  return syncInFlight;
}

/** Старое имя — отправляет всю очередь, не только деревья. */
export const syncPendingTrees = syncPending;

class ServerUnreachable extends Error {}

/** Загружает фото элемента очереди (один раз) и запоминает адрес в телефоне. */
async function ensurePhoto<T extends { photo_url?: string | null; photoBlob?: Blob }>(
  item: T,
  name: string,
  save: (item: T) => Promise<void>
): Promise<string | null> {
  if (item.photo_url || !item.photoBlob) return item.photo_url || null;
  try {
    item.photo_url = await uploadPhoto(item.photoBlob, name);
  } catch (err) {
    // Сервер недоступен — не ждём таймаут на каждом фото, пробуем позже целиком
    if (isNetworkError(err)) throw new ServerUnreachable();
    throw err;
  }
  await save(item);
  return item.photo_url;
}

async function doSync(): Promise<SyncResult> {
  const pending = await getPendingTrees();
  const ops = await getPendingTaskOps();
  const total = pending.length + ops.length;
  if (total === 0) return { synced: 0, failed: 0, rejected: 0 };
  const offline = { synced: 0, failed: total, rejected: 0 };

  const preparedTrees: Array<{ item: OfflinePendingTree; photo_url: string | null }> = [];
  const creates: Array<{ op: OfflineTaskCreateOp; photo_url: string | null }> = [];
  const completes: Array<{ op: OfflineTaskCompleteOp; photo_url: string | null }> = [];
  let failed = 0;

  try {
    for (const item of pending) {
      try {
        const photoUrl = await ensurePhoto(item, `${item.client_id}.jpg`, addPendingTree);
        preparedTrees.push({ item, photo_url: photoUrl });
      } catch (err) {
        if (err instanceof ServerUnreachable) throw err;
        failed += 1;
      }
    }

    // Задача к дереву, которое само не уходит в этом пакете, подождёт:
    // иначе сервер не найдёт дерево и задача пропадёт.
    const heldTrees = new Set(
      pending.filter((p) => !preparedTrees.some((t) => t.item === p)).map((p) => p.client_id)
    );
    const heldTasks = new Set<string>();

    for (const op of ops) {
      const waitsForTree = op.tree_client_id !== null && heldTrees.has(op.tree_client_id);
      const waitsForTask = op.kind === "complete" && op.task_client_id !== null && heldTasks.has(op.task_client_id);
      if (waitsForTree || waitsForTask) {
        if (op.kind === "create") heldTasks.add(op.client_id);
        failed += 1;
        continue;
      }
      try {
        const photoUrl = await ensurePhoto(op, `${op.op_id}.jpg`, addPendingTaskOp);
        if (op.kind === "create") creates.push({ op, photo_url: photoUrl });
        else completes.push({ op, photo_url: photoUrl });
      } catch (err) {
        if (err instanceof ServerUnreachable) throw err;
        if (op.kind === "create") heldTasks.add(op.client_id);
        failed += 1;
      }
    }
  } catch (err) {
    if (err instanceof ServerUnreachable) return offline;
    throw err;
  }

  if (preparedTrees.length + creates.length + completes.length === 0) {
    return { synced: 0, failed, rejected: 0 };
  }

  let resp: Response;
  try {
    resp = await fetchWithTimeout(
      apiUrl("/api/offline-sync"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trees: preparedTrees.map(({ item, photo_url }) => ({
            client_id: item.client_id,
            species: item.species,
            height_m: item.height_m,
            condition: item.condition,
            latitude: item.latitude,
            longitude: item.longitude,
            photo_url,
            notes: item.notes,
            is_demo: false,
            created_at: item.created_at,
          })),
          tasks: creates.map(({ op, photo_url }) => ({
            client_id: op.client_id,
            tree_id: op.tree_id,
            tree_client_id: op.tree_client_id,
            task_type: op.task_type,
            notes: op.notes || null,
            photo_before_url: photo_url,
            created_at: op.created_at,
          })),
          task_updates: completes.map(({ op, photo_url }) => ({
            op_id: op.op_id,
            task_id: op.task_id,
            task_client_id: op.task_client_id,
            status: "done",
            photo_after_url: photo_url,
            tree_condition: op.tree_condition ?? null,
            completed_at: op.completed_at,
          })),
        }),
      },
      UPLOAD_TIMEOUT_MS
    );
  } catch {
    // Сеть/сервер недоступны — очередь остаётся в телефоне до следующей попытки
    return offline;
  }

  if (!resp.ok) return offline;

  const body: { task_results?: ItemResult[]; task_update_results?: ItemResult[] } = await resp
    .json()
    .catch(() => ({}));

  for (const { item } of preparedTrees) {
    await removePendingTree(item.client_id);
  }
  let synced = preparedTrees.length;
  let rejected = 0;

  // Задачу убираем из очереди, только если сервер ответил именно про неё.
  // Старый сервер без поддержки задач промолчит — тогда задачи останутся в телефоне.
  const byId = new Map<string, ItemResult>();
  for (const r of [...(body.task_results ?? []), ...(body.task_update_results ?? [])]) {
    byId.set(r.client_id, r);
  }
  for (const { op } of [...creates, ...completes]) {
    const r = byId.get(op.kind === "create" ? op.client_id : op.op_id);
    if (!r) {
      failed += 1;
      continue;
    }
    await removePendingTaskOp(op.op_id);
    if (r.status === "rejected") rejected += 1;
    else synced += 1;
  }

  return { synced, failed, rejected };
}
