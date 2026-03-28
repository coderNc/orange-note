import { create } from "zustand";
import type { EditorMode, ProviderConfig, RetrievalSettings } from "@/shared/contracts";
import { i18n } from "@/locales/i18n";

const STORAGE_KEY = "orange-note.settings";
const MIN_RECENT_VAULT_LIMIT = 1;
const MAX_RECENT_VAULT_LIMIT = 20;

export interface GeneralSettings {
  defaultVaultPath: string;
  autoOpenLastVault: boolean;
  recentVaultLimit: number;
}

export interface EditorSettings {
  defaultMode: EditorMode;
  autosaveDelayMs: number;
  wordWrap: boolean;
  showLineNumbers: boolean;
  fontSize: number;
}

export interface LanguageSettings {
  language: "zh-CN" | "en";
}

export interface AppSettingsState {
  general: GeneralSettings;
  ai: ProviderConfig;
  retrieval: RetrievalSettings;
  editor: EditorSettings;
  language: LanguageSettings;
  hydrated: boolean;
  hydrate: () => void;
  setGeneral: (patch: Partial<GeneralSettings>) => void;
  setAi: (patch: Partial<ProviderConfig>) => void;
  setRetrieval: (patch: Partial<RetrievalSettings>) => void;
  setEditor: (patch: Partial<EditorSettings>) => void;
  setLanguage: (language: LanguageSettings["language"]) => void;
  reset: () => void;
}

const DEFAULT_SETTINGS: Omit<AppSettingsState, "hydrated" | "hydrate" | "setGeneral" | "setAi" | "setRetrieval" | "setEditor" | "setLanguage" | "reset"> = {
  general: {
    defaultVaultPath: "",
    autoOpenLastVault: true,
    recentVaultLimit: 6,
  },
  ai: {
    baseUrl: "https://api.openai.com/v1",
    apiKey: "",
    chatModel: "gpt-4.1-mini",
    embeddingModel: "text-embedding-3-large",
    rerankerModel: "",
    timeoutMs: 60000,
  },
  retrieval: {
    chunkSize: 800,
    chunkOverlap: 160,
    topK: 8,
    rerankTopK: 4,
  },
  editor: {
    defaultMode: "wysiwyg",
    autosaveDelayMs: 900,
    wordWrap: true,
    showLineNumbers: false,
    fontSize: 15,
  },
  language: {
    language: "zh-CN",
  },
};

function normalizeGeneralSettings(general?: Partial<GeneralSettings>): GeneralSettings {
  const recentVaultLimit = Number.isFinite(general?.recentVaultLimit)
    ? Math.min(
        MAX_RECENT_VAULT_LIMIT,
        Math.max(MIN_RECENT_VAULT_LIMIT, Math.trunc(general?.recentVaultLimit ?? DEFAULT_SETTINGS.general.recentVaultLimit)),
      )
    : DEFAULT_SETTINGS.general.recentVaultLimit;

  return {
    defaultVaultPath: typeof general?.defaultVaultPath === "string" ? general.defaultVaultPath.trim() : DEFAULT_SETTINGS.general.defaultVaultPath,
    autoOpenLastVault: typeof general?.autoOpenLastVault === "boolean" ? general.autoOpenLastVault : DEFAULT_SETTINGS.general.autoOpenLastVault,
    recentVaultLimit,
  };
}

function readStoredSettings() {
  if (typeof window === "undefined") {
    return DEFAULT_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return DEFAULT_SETTINGS;
    }

    const parsed = JSON.parse(raw) as Partial<typeof DEFAULT_SETTINGS>;
    return {
      general: normalizeGeneralSettings(parsed.general),
      ai: { ...DEFAULT_SETTINGS.ai, ...parsed.ai },
      retrieval: { ...DEFAULT_SETTINGS.retrieval, ...parsed.retrieval },
      editor: { ...DEFAULT_SETTINGS.editor, ...parsed.editor },
      language: { ...DEFAULT_SETTINGS.language, ...parsed.language },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function persistSettings(state: Pick<AppSettingsState, "general" | "ai" | "retrieval" | "editor" | "language">) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function applyLanguage(language: LanguageSettings["language"]) {
  if (typeof document !== "undefined") {
    document.documentElement.lang = language;
  }

  void i18n.changeLanguage(language);
}

export const useSettingsStore = create<AppSettingsState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  hydrated: false,
  hydrate: () => {
    const state = readStoredSettings();
    applyLanguage(state.language.language);
    persistSettings(state);
    set({ ...state, hydrated: true });
  },
  setGeneral: (patch) => {
    const next = normalizeGeneralSettings({ ...get().general, ...patch });
    const state = { ...get(), general: next };
    persistSettings({
      general: state.general,
      ai: state.ai,
      retrieval: state.retrieval,
      editor: state.editor,
      language: state.language,
    });
    set({ general: next });
  },
  setAi: (patch) => {
    const next = { ...get().ai, ...patch };
    const state = { ...get(), ai: next };
    persistSettings({
      general: state.general,
      ai: state.ai,
      retrieval: state.retrieval,
      editor: state.editor,
      language: state.language,
    });
    set({ ai: next });
  },
  setRetrieval: (patch) => {
    const next = { ...get().retrieval, ...patch };
    const state = { ...get(), retrieval: next };
    persistSettings({
      general: state.general,
      ai: state.ai,
      retrieval: state.retrieval,
      editor: state.editor,
      language: state.language,
    });
    set({ retrieval: next });
  },
  setEditor: (patch) => {
    const next = { ...get().editor, ...patch };
    const state = { ...get(), editor: next };
    persistSettings({
      general: state.general,
      ai: state.ai,
      retrieval: state.retrieval,
      editor: state.editor,
      language: state.language,
    });
    set({ editor: next });
  },
  setLanguage: (language) => {
    const next = { language };
    applyLanguage(language);
    const state = { ...get(), language: next };
    persistSettings({
      general: state.general,
      ai: state.ai,
      retrieval: state.retrieval,
      editor: state.editor,
      language: state.language,
    });
    set({ language: next });
  },
  reset: () => {
    applyLanguage(DEFAULT_SETTINGS.language.language);
    persistSettings(DEFAULT_SETTINGS);
    set({ ...DEFAULT_SETTINGS });
  },
}));

export function useHydrateSettings() {
  const hydrate = useSettingsStore((state) => state.hydrate);

  if (!useSettingsStore.getState().hydrated) {
    hydrate();
  }
}
