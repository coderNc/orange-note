import { create } from "zustand";
import type { AppearanceSettings, ThemeMode } from "@/shared/contracts";

const DEFAULT_SETTINGS: AppearanceSettings = {
  theme: "light",
  sidebarWidth: 300,
  aiPanelWidth: 380,
  glassMode: "adaptive",
};

const STORAGE_KEY = "orange-note.appearance";

interface ThemeState {
  appearance: AppearanceSettings;
  setTheme: (theme: ThemeMode) => void;
  setSidebarWidth: (width: number) => void;
  setAiPanelWidth: (width: number) => void;
  setGlassMode: (mode: AppearanceSettings["glassMode"]) => void;
  hydrate: () => void;
}

function readStoredAppearance() {
  if (typeof window === "undefined") {
    return DEFAULT_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_SETTINGS;
    }

    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppearanceSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function applyTheme(theme: ThemeMode) {
  if (typeof document === "undefined") {
    return;
  }

  const resolvedTheme =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;

  document.documentElement.dataset.theme = resolvedTheme;
}

function persistAppearance(appearance: AppearanceSettings) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance));
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  appearance: DEFAULT_SETTINGS,
  setTheme: (theme) => {
    const appearance = { ...get().appearance, theme };
    applyTheme(theme);
    persistAppearance(appearance);
    set({ appearance });
  },
  setSidebarWidth: (sidebarWidth) => {
    const appearance = { ...get().appearance, sidebarWidth };
    persistAppearance(appearance);
    set({ appearance });
  },
  setAiPanelWidth: (aiPanelWidth) => {
    const appearance = { ...get().appearance, aiPanelWidth };
    persistAppearance(appearance);
    set({ appearance });
  },
  setGlassMode: (glassMode) => {
    const appearance = { ...get().appearance, glassMode };
    persistAppearance(appearance);
    set({ appearance });
  },
  hydrate: () => {
    const appearance = readStoredAppearance();
    applyTheme(appearance.theme);
    set({ appearance });
  },
}));

export function initializeTheme() {
  useThemeStore.getState().hydrate();
}
