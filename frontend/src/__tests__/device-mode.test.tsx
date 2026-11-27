import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AddTreeModal } from "../components/AddTreeModal";
import { TasksPanel } from "../components/TasksPanel";
import { OfflinePanel } from "../components/OfflinePanel";
import { detectDeviceMode } from "../device";
import { treesToCsv } from "../utils/csv";
import type { SpeciesInfo, Tree } from "../types";

const SPECIES: SpeciesInfo[] = [
  { id: "ulmus_pumila", name_ru: "Карагач (Вяз приземистый)", name_kk: "Қарағаш", latin_name: "Ulmus pumila", description: "" },
];

const tree = (over: Partial<Tree> = {}): Tree => ({
  id: 1, client_id: null, species: "Карагач (Вяз приземистый)", height_m: 6.5, condition: "good",
  latitude: 43.6515, longitude: 51.158, photo_url: null, notes: null,
  is_demo: false, created_at: "2026-11-13T00:00:00Z", ...over,
});

function mockGeolocation() {
  const watchPosition = vi.fn(() => 1);
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { watchPosition, clearWatch: vi.fn(), getCurrentPosition: vi.fn() },
  });
  return watchPosition;
}

afterEach(() => vi.restoreAllMocks());

describe("режимы ПК и телефона", () => {
  it("без matchMedia (старый браузер) считаем, что это телефон", () => {
    expect(detectDeviceMode()).toBe("field");
  });

  it("ПК: мышь и широкий экран", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    expect(detectDeviceMode()).toBe("office");
    vi.unstubAllGlobals();
  });

  it("телефон: сразу ищет GPS и предлагает «Найти меня»", () => {
    const watch = mockGeolocation();
    render(<AddTreeModal speciesCatalog={SPECIES} isOnline onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(watch).toHaveBeenCalled();
    // пока ищет спутники, кнопка называется «Ищем...»
    expect(screen.getByRole("button", { name: /Найти меня|Ищем/ })).toBeInTheDocument();
  });

  it("ПК: GPS не запрашивается, точка ставится на карте, фото из файла", () => {
    const watch = mockGeolocation();
    render(<AddTreeModal speciesCatalog={SPECIES} isOnline mode="office" onClose={vi.fn()} onCreated={vi.fn()} />);
    expect(watch).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Найти меня|Ищем/ })).toBeNull();
    expect(screen.getByText(/Кликните по карте на месте дерева/)).toBeInTheDocument();
    expect(screen.getByText("Фото из файла")).toBeInTheDocument();
  });

  it("ПК: в задачах нет сортировки «Рядом со мной»", () => {
    const { rerender } = render(<TasksPanel items={[]} onClose={vi.fn()} onOpenTree={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Рядом со мной/ })).toBeInTheDocument();
    rerender(<TasksPanel items={[]} mode="office" onClose={vi.fn()} onOpenTree={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Рядом со мной/ })).toBeNull();
  });

  it("ПК: в офлайн-панели нет скачивания и установки", () => {
    render(
      <OfflinePanel status={{ ready: false, downloadedAt: null, treesCount: 0, tilesCount: 0 }} pendingCount={2}
        isOnline mode="office" onClose={vi.fn()} onStatusChange={vi.fn()} onSyncNow={vi.fn()} />
    );
    expect(screen.queryByRole("button", { name: /Скачать/ })).toBeNull();
    expect(screen.queryByTestId("install-card")).toBeNull();
    expect(screen.getByRole("button", { name: /Отправить/ })).toBeInTheDocument();
  });

  it("CSV для Excel: BOM, «;», микрорайон, без неотправленных", () => {
    const csv = treesToCsv([tree({ notes: 'у "школы"; двор' }), tree({ id: -3 })]);
    expect(csv.startsWith("﻿№;Вид;")).toBe(true);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("10 микрорайон");
    expect(lines[1]).toContain("6,5");
    expect(lines[1]).toContain('"у ""школы""; двор"');
  });
});
