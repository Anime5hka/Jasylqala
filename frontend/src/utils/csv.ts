import { districtName, districtOf } from "../districts";
import { CONDITION_LABELS, type Tree } from "../types";

/** Excel выполняет ячейку, начинающуюся с = + - @, как формулу: заметки пишут люди, поэтому экранируем */
function cell(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Паспорта деревьев в CSV для Excel: разделитель «;» и BOM — так русский Excel открывает
 * файл двойным щелчком без мастера импорта. Деревья, ещё не отправленные с телефона, не входят.
 */
export function treesToCsv(trees: Tree[]): string {
  const head = ["№", "Вид", "Высота, м", "Состояние", "Микрорайон", "Широта", "Долгота", "Внесено", "Демо", "Заметки", "Фото"];
  const rows = trees
    .filter((t) => t.id > 0)
    .sort((a, b) => a.id - b.id)
    .map((t) => {
      const d = districtOf(t.latitude, t.longitude);
      return [
        t.id,
        t.species,
        String(t.height_m).replace(".", ","),
        CONDITION_LABELS[t.condition]?.toLowerCase() ?? t.condition,
        d ? districtName(d) : "",
        t.latitude.toFixed(6),
        t.longitude.toFixed(6),
        t.created_at.slice(0, 10),
        t.is_demo ? "да" : "",
        t.notes ?? "",
        t.photo_url ?? "",
      ];
    });
  return "﻿" + [head, ...rows].map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";
}

export function downloadCsv(trees: Tree[]): void {
  const blob = new Blob([treesToCsv(trees)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `jasylqala-derevya-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
