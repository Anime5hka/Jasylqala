import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as api from "../api";
import { TreePassportModal } from "../components/TreePassportModal";
import * as offlineDb from "../offline/db";
import { applyPendingConditions, tasksForTree } from "../offline/tasks";
import type { CareTask, OfflinePendingTree, OfflineTaskOp, Tree } from "../types";

const makeTree = (over: Partial<Tree> = {}): Tree => ({
  id: 7,
  client_id: "c-7",
  species: "Карагач (Вяз приземистый)",
  height_m: 5,
  condition: "poor",
  latitude: 43.6515,
  longitude: 51.158,
  photo_url: null,
  notes: null,
  is_demo: false,
  created_at: "2026-11-13T00:00:00Z",
  tasks: [],
  ...over,
});

const serverTask = (over: Partial<CareTask> = {}): CareTask => ({
  id: 3,
  tree_id: 7,
  client_id: null,
  task_type: "watering",
  status: "pending",
  notes: null,
  photo_before_url: null,
  photo_after_url: null,
  created_at: "2026-11-14T10:00:00Z",
  completed_at: null,
  ...over,
});

const createOp = (over: Partial<Extract<OfflineTaskOp, { kind: "create" }>> = {}): OfflineTaskOp => ({
  op_id: "task-a",
  kind: "create",
  client_id: "task-a",
  tree_id: 7,
  tree_client_id: "c-7",
  task_type: "pruning",
  notes: "сухие ветки",
  created_at: "2026-11-15T09:00:00Z",
  ...over,
});

const closeOp = (over: Partial<Extract<OfflineTaskOp, { kind: "complete" }>> = {}): OfflineTaskOp => ({
  op_id: "close-a",
  kind: "complete",
  task_id: 3,
  task_client_id: null,
  tree_id: 7,
  tree_client_id: "c-7",
  tree_condition: "good",
  completed_at: "2026-11-15T10:00:00Z",
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("tasksForTree: journal = server + phone queue", () => {
  it("adds queued tasks and marks queued closes as done", () => {
    const list = tasksForTree(makeTree(), [serverTask(), serverTask({ id: 4, tree_id: 99 })], [createOp(), closeOp()]);
    expect(list.map((t) => t.task_type)).toEqual(["pruning", "watering"]); // новые сверху
    expect(list[0]).toMatchObject({ pending: true, status: "pending", client_id: "task-a" });
    expect(list[1]).toMatchObject({ id: 3, status: "done", pending: true });
  });

  it("finds tasks of a tree that is itself still in the queue (by client_id)", () => {
    const queuedTree = makeTree({ id: -1, client_id: "tree-new" });
    const op = createOp({ tree_id: null, tree_client_id: "tree-new" });
    expect(tasksForTree(queuedTree, [], [op])).toHaveLength(1);
    expect(tasksForTree(makeTree(), [], [op])).toHaveLength(0);
  });

  it("does not show a task twice once the server already has it", () => {
    const list = tasksForTree(makeTree(), [serverTask({ id: 10, client_id: "task-a" })], [createOp()]);
    expect(list).toHaveLength(1);
    expect(list[0].pending).toBeFalsy();
  });

  it("closing a queued task by its client_id", () => {
    const list = tasksForTree(makeTree(), [], [createOp(), closeOp({ task_id: null, task_client_id: "task-a" })]);
    expect(list[0].status).toBe("done");
  });

  it("condition from an offline close is shown on the map right away", () => {
    const [tree] = applyPendingConditions([makeTree()], [closeOp()]);
    expect(tree.condition).toBe("good");
  });
});

describe("TreePassportModal: tasks without network", () => {
  const renderPassport = (tree: Tree, extra: Record<string, unknown> = {}) => {
    const props = { tree, isOnline: false, onClose: vi.fn(), onUpdated: vi.fn(), onServerUnreachable: vi.fn(), ...extra };
    render(<TreePassportModal {...props} />);
    return props;
  };

  it("offline: new task goes to the phone queue, no network calls", async () => {
    const addSpy = vi.spyOn(offlineDb, "addPendingTaskOp").mockResolvedValue(undefined);
    const createSpy = vi.spyOn(api, "createCareTask");
    const props = renderPassport(makeTree());

    fireEvent.change(screen.getByPlaceholderText(/Комментарий/i), { target: { value: "полив 20 л" } });
    fireEvent.click(screen.getByRole("button", { name: /Добавить задачу/i }));

    await waitFor(() => expect(addSpy).toHaveBeenCalledTimes(1));
    expect(addSpy.mock.calls[0][0]).toMatchObject({
      kind: "create",
      tree_id: 7,
      tree_client_id: "c-7",
      task_type: "watering",
      notes: "полив 20 л",
    });
    expect(createSpy).not.toHaveBeenCalled();
    expect(props.onUpdated).toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent(/Сохранено в телефоне/);
  });

  it("tree still waiting to be sent: tasks section is available and queues by tree client_id", async () => {
    const addSpy = vi.spyOn(offlineDb, "addPendingTaskOp").mockResolvedValue(undefined);
    renderPassport(makeTree({ id: -1, client_id: "tree-new" }), { isOnline: true });
    fireEvent.click(screen.getByRole("button", { name: /Добавить задачу/i }));
    await waitFor(() => expect(addSpy).toHaveBeenCalled());
    expect(addSpy.mock.calls[0][0]).toMatchObject({ tree_id: null, tree_client_id: "tree-new" });
  });

  it("online but server unreachable: task is queued with the same client_id", async () => {
    const createSpy = vi.spyOn(api, "createCareTask").mockRejectedValue(new api.NetworkError());
    const addSpy = vi.spyOn(offlineDb, "addPendingTaskOp").mockResolvedValue(undefined);
    const props = renderPassport(makeTree(), { isOnline: true });

    fireEvent.click(screen.getByRole("button", { name: /Добавить задачу/i }));

    await waitFor(() => expect(addSpy).toHaveBeenCalled());
    const sentId = createSpy.mock.calls[0][1].client_id;
    expect(sentId).toBeTruthy();
    expect(addSpy.mock.calls[0][0]).toMatchObject({ kind: "create", client_id: sentId });
    expect(props.onServerUnreachable).toHaveBeenCalled();
  });

  it("server rejects with a data error: nothing is queued, error is shown", async () => {
    vi.spyOn(api, "createCareTask").mockRejectedValue(new Error("Дерево не найдено"));
    const addSpy = vi.spyOn(offlineDb, "addPendingTaskOp").mockResolvedValue(undefined);
    renderPassport(makeTree(), { isOnline: true });
    fireEvent.click(screen.getByRole("button", { name: /Добавить задачу/i }));
    expect(await screen.findByText("Дерево не найдено")).toBeInTheDocument();
    expect(addSpy).not.toHaveBeenCalled();
  });

  it("closing a task offline queues it with the new condition", async () => {
    const addSpy = vi.spyOn(offlineDb, "addPendingTaskOp").mockResolvedValue(undefined);
    const updateSpy = vi.spyOn(api, "updateCareTask");
    renderPassport(makeTree({ tasks: [serverTask()] }));

    fireEvent.click(screen.getByRole("button", { name: /Отметить выполненным/i }));
    fireEvent.change(screen.getByLabelText(/Состояние дерева после ухода/i), { target: { value: "good" } });
    fireEvent.click(screen.getByRole("button", { name: /Закрыть задачу/i }));

    await waitFor(() => expect(addSpy).toHaveBeenCalled());
    expect(addSpy.mock.calls[0][0]).toMatchObject({ kind: "complete", task_id: 3, tree_condition: "good" });
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it("closing a task that is itself still queued refers to it by client_id even when online", async () => {
    const addSpy = vi.spyOn(offlineDb, "addPendingTaskOp").mockResolvedValue(undefined);
    const updateSpy = vi.spyOn(api, "updateCareTask");
    const queued = serverTask({ id: -1, client_id: "task-a", pending: true });
    renderPassport(makeTree({ tasks: [queued] }), { isOnline: true });

    expect(screen.getByText("Ожидает отправки")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Отметить выполненным/i }));
    fireEvent.click(screen.getByRole("button", { name: /Закрыть задачу/i }));

    await waitFor(() => expect(addSpy).toHaveBeenCalled());
    expect(addSpy.mock.calls[0][0]).toMatchObject({ task_id: null, task_client_id: "task-a" });
    expect(updateSpy).not.toHaveBeenCalled();
  });
});

describe("syncPending: one batch for trees and tasks (real IndexedDB queue)", () => {
  const pendingTree: OfflinePendingTree = {
    client_id: "tree-new",
    species: "Карагач (Вяз приземистый)",
    height_m: 4,
    condition: "fair",
    latitude: 43.65,
    longitude: 51.158,
    notes: "",
    created_at: "2026-11-15T08:00:00Z",
  };

  beforeEach(async () => {
    for (const t of await offlineDb.getPendingTrees()) await offlineDb.removePendingTree(t.client_id);
    for (const op of await offlineDb.getPendingTaskOps()) await offlineDb.removePendingTaskOp(op.op_id);
  });

  const okResponse = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

  it("sends tree, its task and the close together, then empties the queue", async () => {
    await offlineDb.addPendingTree(pendingTree);
    await offlineDb.addPendingTaskOp(createOp({ tree_id: null, tree_client_id: "tree-new" }));
    await offlineDb.addPendingTaskOp(closeOp({ task_id: null, task_client_id: "task-a", tree_id: null, tree_client_id: "tree-new" }));

    const fetchMock = vi.fn().mockResolvedValue(
      okResponse({
        synced: 1,
        skipped_duplicates: 0,
        trees: [],
        task_results: [{ client_id: "task-a", status: "created", id: 1 }],
        task_update_results: [{ client_id: "close-a", status: "updated", id: 1 }],
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await offlineDb.syncPending();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.trees[0]).toMatchObject({ client_id: "tree-new", created_at: "2026-11-15T08:00:00Z" });
    expect(body.tasks[0]).toMatchObject({ client_id: "task-a", tree_client_id: "tree-new", created_at: "2026-11-15T09:00:00Z" });
    expect(body.task_updates[0]).toMatchObject({ op_id: "close-a", task_client_id: "task-a", tree_condition: "good" });
    expect(res).toEqual({ synced: 3, failed: 0, rejected: 0 });
    expect(await offlineDb.getPendingTrees()).toHaveLength(0);
    expect(await offlineDb.getPendingTaskOps()).toHaveLength(0);
  });

  it("server without task support: tasks stay in the phone instead of being lost", async () => {
    await offlineDb.addPendingTaskOp(createOp());
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse({ synced: 0, skipped_duplicates: 0, trees: [] })));

    const res = await offlineDb.syncPending();
    expect(res.failed).toBe(1);
    expect(await offlineDb.getPendingTaskOps()).toHaveLength(1);
  });

  it("rejected task (tree deleted) leaves the queue and is reported", async () => {
    await offlineDb.addPendingTaskOp(createOp());
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        okResponse({ trees: [], task_results: [{ client_id: "task-a", status: "rejected" }], task_update_results: [] })
      )
    );
    expect(await offlineDb.syncPending()).toEqual({ synced: 0, failed: 0, rejected: 1 });
    expect(await offlineDb.getPendingTaskOps()).toHaveLength(0);
  });

  it("no connection: everything stays queued", async () => {
    await offlineDb.addPendingTree(pendingTree);
    await offlineDb.addPendingTaskOp(createOp());
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    expect(await offlineDb.syncPending()).toEqual({ synced: 0, failed: 2, rejected: 0 });
    expect(await offlineDb.getPendingTrees()).toHaveLength(1);
    expect(await offlineDb.getPendingTaskOps()).toHaveLength(1);
  });

  it("two sync calls at once send the queue only once", async () => {
    await offlineDb.addPendingTree(pendingTree);
    const fetchMock = vi.fn().mockResolvedValue(okResponse({ synced: 1, skipped_duplicates: 0, trees: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const [a, b] = await Promise.all([offlineDb.syncPending(), offlineDb.syncPending()]);
    expect(a).toBe(b);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
