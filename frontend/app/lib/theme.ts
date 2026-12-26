import { useCallback, useEffect, useState } from "react";

export type Appearance = "light" | "dark" | "system";

export const APPEARANCE_STORAGE_KEY = "pdf-workspace-appearance";

function parseAppearance(value: string | null): Appearance {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function getStoredAppearance(): Appearance {
  if (typeof window === "undefined") return "system";
  try {
    return parseAppearance(window.localStorage.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function resolveAppearance(appearance: Appearance): "light" | "dark" {
  if (appearance === "dark") return "dark";
  if (appearance === "light") return "light";
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyAppearance(appearance: Appearance): "light" | "dark" {
  const resolved = resolveAppearance(appearance);
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, appearance);
    } catch {
      // Storage can be unavailable in private browsing; the DOM theme still applies.
    }
  }
  return resolved;
}

export function useAppearance() {
  const [appearance, setAppearanceState] = useState<Appearance>(() => getStoredAppearance());

  useEffect(() => {
    applyAppearance(appearance);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemChange = () => {
      if (appearance === "system") applyAppearance("system");
    };
    media.addEventListener("change", handleSystemChange);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== APPEARANCE_STORAGE_KEY) return;
      const next = parseAppearance(event.newValue);
      setAppearanceState(next);
      applyAppearance(next);
    };
    window.addEventListener("storage", handleStorage);

    return () => {
      media.removeEventListener("change", handleSystemChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [appearance]);

  const setAppearance = useCallback((next: Appearance) => {
    setAppearanceState(next);
    applyAppearance(next);
  }, []);

  return { appearance, setAppearance };
}
