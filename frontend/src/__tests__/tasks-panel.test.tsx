import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TasksPanel, waitingLabel } from "../components/TasksPanel";
import { openTaskItems } from "../offline/tasks";
import type { CareTask, OfflineTaskOp, Tree } from "../types";

const NOW = Date.parse("2026-11-17T12:00:00Z");

const tree = (id: number, over: Partial<Tree> = {}): Tree => ({
  id,
  client_id: `c-${id}`,
  species: `Вид ${id}`,
  height_m: 5,
  condition: "good",
  latitude: 43.6515,
  longitude: 51.158,
  photo_url: null,
  notes: null,
  is_demo: false,
  created_at: "2026-11-01T00:00:00Z",
  ...over,
});

const task = (id: number, treeId: number, over: Partial<CareTask> = {}): CareTask => ({
  id,
  tree_id: treeId,
  client_id: null,
  task_type: "watering",
  status: "pending",
  notes: null,
  photo_before_url: null,
  photo_after_url: null,
  created_at: "2026-11-16T08:00:00Z",
  completed_at: null,
  ...over,
});

afterEach(() => vi.restoreAllMocks());

describe("openTaskItems", () => {
  it("lists only open tasks, includes queued ones and drops tasks closed offline", () => {
    const trees = [tree(1), tree(2)];
    const ops: OfflineTaskOp[] = [
      {
        op_id: "task-q", kind: "create", client_id: "task-q", tree_id: 2, tree_client_id: "c-2",
        task_type: "pruning", notes: "", created_at: "2026-11-17T09:00:00Z",
      },
      {
        op_id: "close-1", kind: "complete", task_id: 11, task_client_id: null, tree_id: 1,
        tree_client_id: "c-1", completed_at: "2026-11-17T10:00:00Z",
      },
    ];
    const items = openTaskItems(trees, [task(10, 1), task(11, 1), task(12, 1, { status: "done" })], ops);
    expect(items.map((i) => [i.tree.id, i.task.id > 0 ? i.task.id : i.task.client_id])).toEqual([
      [1, 10],
      [2, "task-q"],
    ]);
  });
});

describe("waitingLabel", () => {
  it("says how long the task has been waiting", () => {
    expect(waitingLabel("2026-11-17T08:00:00Z", NOW)).toBe("сегодня");
    expect(waitingLabel("2026-11-16T08:00:00Z", NOW)).toBe("вчера");
    expect(waitingLabel("2026-11-10T08:00:00Z", NOW)).toBe("7 дн. назад");
  });
});

describe("TasksPanel", () => {
  const items = [
    { tree: tree(1, { species: "Карагач" }), task: task(1, 1, { created_at: "2026-11-16T08:00:00Z", notes: "20 л" }) },
    { tree: tree(2, { species: "Тополь", latitude: 43.7, longitude: 51.3 }), task: task(2, 2, { task_type: "pruning", created_at: "2026-11-10T08:00:00Z" }) },
    { tree: tree(3, { species: "Джида", latitude: 43.6516, longitude: 51.1581 }), task: task(3, 3, { created_at: "2026-11-15T08:00:00Z", pending: true }) },
  ];
  const renderPanel = () => {
    const onOpenTree = vi.fn();
    render(<TasksPanel items={items} onClose={vi.fn()} onOpenTree={onOpenTree} now={NOW} />);
    return { onOpenTree };
  };
  const species = () =>
    within(screen.getByRole("list", { name: "Список задач" }))
      .getAllByRole("listitem")
      .map((li) => li.querySelector(".work-item-species")?.textContent);

  it("shows the longest-waiting tasks first, with counts per type", () => {
    renderPanel();
    expect(species()).toEqual(["Тополь", "Джида", "Карагач"]);
    expect(screen.getByRole("button", { name: /Все · 3/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Полив · 2/ })).toBeInTheDocument();
    expect(screen.getByText("Ожидает отправки")).toBeInTheDocument();
  });

  it("filters by type of work", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /Обрезка · 1/ }));
    expect(species()).toEqual(["Тополь"]);
  });

  it("pilot-only toggle hides trees outside the quarter", () => {
    renderPanel();
    fireEvent.click(screen.getByLabelText(/Только пилотный квартал/));
    expect(species()).not.toContain("Тополь");
  });

  it("sorts by distance from the brigade's GPS position", () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback) =>
      ok({ coords: { latitude: 43.6516, longitude: 51.1581, accuracy: 5 } } as GeolocationPosition)
    );
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /Рядом со мной/ }));
    expect(species()).toEqual(["Джида", "Карагач", "Тополь"]);
    expect(screen.getAllByText(/\d+ м$|км$/).length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("explains when GPS is refused", () => {
    const getCurrentPosition = vi.fn((_ok: PositionCallback, fail?: PositionErrorCallback | null) =>
      fail?.({ code: 1 } as GeolocationPositionError)
    );
    vi.stubGlobal("navigator", { ...navigator, geolocation: { getCurrentPosition } });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: /Рядом со мной/ }));
    expect(screen.getByText(/разрешите доступ к геолокации/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("opens the tree when a task is tapped", () => {
    const { onOpenTree } = renderPanel();
    fireEvent.click(screen.getByText("Карагач"));
    expect(onOpenTree).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });
});
