import { useCallback, useEffect, useState } from "react";

/**
 * Два режима работы:
 * - field  — телефон/планшет в поле: фото с камеры, GPS, офлайн-пакет, «рядом со мной»;
 * - office — компьютер: точка ставится на карте (GPS ПК по IP ошибается на километры),
 *            фото из файла, выгрузка CSV, без офлайн-пакета и установки.
 * По умолчанию определяется по устройству, вручную переключается кнопкой в шапке и запоминается.
 */
export type DeviceMode = "field" | "office";

const STORAGE_KEY = "jasylqala-device-mode";

/** Тач-экран или узкое окно — поле; мышь и широкий экран — офис. Без matchMedia (тесты, старые браузеры) — поле. */
export function detectDeviceMode(): DeviceMode {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "field";
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const narrow = window.matchMedia("(max-width: 899px)").matches;
  return coarse || narrow ? "field" : "office";
}

function readSaved(): DeviceMode | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === "field" || v === "office" ? v : null;
  } catch {
    return null;
  }
}

export function useDeviceMode(): [DeviceMode, (mode: DeviceMode) => void] {
  const [mode, setModeState] = useState<DeviceMode>(() => readSaved() ?? detectDeviceMode());

  // Пока режим не выбран вручную — следуем за устройством (например, окно сузили)
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const queries = [window.matchMedia("(pointer: coarse)"), window.matchMedia("(max-width: 899px)")];
    const onChange = () => {
      if (!readSaved()) setModeState(detectDeviceMode());
    };
    queries.forEach((q) => q.addEventListener?.("change", onChange));
    return () => queries.forEach((q) => q.removeEventListener?.("change", onChange));
  }, []);

  const setMode = useCallback((next: DeviceMode) => {
    try {
      // Совпадает с автоопределением — не запоминаем, чтобы снова следовать за устройством
      if (next === detectDeviceMode()) localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // приватный режим браузера — просто не запоминаем
    }
    setModeState(next);
  }, []);

  return [mode, setMode];
}
