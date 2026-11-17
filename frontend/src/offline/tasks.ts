import type { CareTask, OfflineTaskOp, Tree } from "../types";

export function makeClientId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Одно и то же дерево: по client_id (переживает отправку) или по серверному id. */
export function sameTree(a: Pick<Tree, "id" | "client_id">, b: Pick<Tree, "id" | "client_id">): boolean {
  if (a.client_id && b.client_id) return a.client_id === b.client_id;
  return a.id > 0 && a.id === b.id;
}

function opIsForTree(op: OfflineTaskOp, tree: Pick<Tree, "id" | "client_id">): boolean {
  if (op.tree_id !== null && tree.id > 0 && op.tree_id === tree.id) return true;
  return op.tree_client_id !== null && op.tree_client_id === tree.client_id;
}

/**
 * Журнал ухода дерева так, как его видит бригада прямо сейчас:
 * задачи с сервера (или из кеша) плюс то, что ещё лежит в очереди телефона.
 */
export function tasksForTree(
  tree: Pick<Tree, "id" | "client_id">,
  serverTasks: CareTask[],
  ops: OfflineTaskOp[]
): CareTask[] {
  const result: CareTask[] = serverTasks
    .filter((t) => tree.id > 0 && t.tree_id === tree.id)
    .map((t) => ({ ...t }));
  const known = new Set(result.map((t) => t.client_id).filter(Boolean));

  let localId = -1;
  for (const op of ops) {
    if (op.kind !== "create" || !opIsForTree(op, tree) || known.has(op.client_id)) continue;
    result.push({
      id: localId--,
      tree_id: tree.id,
      client_id: op.client_id,
      task_type: op.task_type,
      status: "pending",
      notes: op.notes || null,
      photo_before_url: null,
      photo_after_url: null,
      created_at: op.created_at,
      completed_at: null,
      pending: true,
      pendingPhoto: Boolean(op.photoBlob && !op.photo_url),
    });
  }

  for (const op of ops) {
    if (op.kind !== "complete") continue;
    const task = result.find(
      (t) =>
        (op.task_id !== null && t.id === op.task_id) ||
        (op.task_client_id !== null && t.client_id === op.task_client_id)
    );
    if (!task || task.status === "done") continue;
    task.status = "done";
    task.completed_at = op.completed_at;
    task.pending = true;
    if (op.photoBlob && !op.photo_url) task.pendingPhoto = true;
  }

  return result.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Ключ дерева, который не меняется после отправки офлайн-дерева на сервер. */
export function treeKey(tree: Pick<Tree, "id" | "client_id">): string {
  return tree.client_id || `id:${tree.id}`;
}

export interface OpenTaskItem {
  tree: Tree;
  task: CareTask;
}

/**
 * Все невыполненные задачи по живым деревьям — список работы для бригады.
 * Учитывает очередь телефона: задача, закрытая без сети, из списка уходит сразу.
 */
export function openTaskItems(trees: Tree[], serverTasks: CareTask[], ops: OfflineTaskOp[]): OpenTaskItem[] {
  const items: OpenTaskItem[] = [];
  for (const tree of trees) {
    for (const task of tasksForTree(tree, serverTasks, ops)) {
      if (task.status !== "done") items.push({ tree, task });
    }
  }
  return items;
}

/** Состояние дерева, записанное при закрытии задачи без сети, сразу видно на карте. */
export function applyPendingConditions<T extends Tree>(trees: T[], ops: OfflineTaskOp[]): T[] {
  const closes = ops.filter((op) => op.kind === "complete" && op.tree_condition);
  if (closes.length === 0) return trees;
  return trees.map((tree) => {
    let condition = tree.condition;
    for (const op of closes) {
      if (op.kind === "complete" && op.tree_condition && opIsForTree(op, tree)) condition = op.tree_condition;
    }
    return condition === tree.condition ? tree : { ...tree, condition };
  });
}
