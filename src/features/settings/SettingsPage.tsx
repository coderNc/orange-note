import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Clock3,
  FolderOpen,
  Languages,
  LayoutPanelLeft,
  Monitor,
  Moon,
  Palette,
  PanelLeft,
  PanelRight,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
  Type,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { AppChrome } from "@/components/AppChrome";
import { useThemeStore } from "@/features/theme/theme-store";
import { useSettingsStore } from "@/features/settings/settings-store";
import type { EditorSettings } from "@/features/settings/settings-store";
import { tauri } from "@/shared/tauri";
import "./settings-page.css";

type SectionId = "general" | "ai" | "retrieval" | "editor" | "appearance" | "language";

type SectionMeta = {
  id: SectionId;
  label: string;
  description: string;
  icon: LucideIcon;
};

export function SettingsPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [activeSection, setActiveSection] = useState<SectionId>("general");
  const [providerCheckMessage, setProviderCheckMessage] = useState("");
  const [isCheckingProvider, setIsCheckingProvider] = useState(false);
  const hydrate = useSettingsStore((state) => state.hydrate);
  const resetSettings = useSettingsStore((state) => state.reset);
  const general = useSettingsStore((state) => state.general);
  const ai = useSettingsStore((state) => state.ai);
  const retrieval = useSettingsStore((state) => state.retrieval);
  const editor = useSettingsStore((state) => state.editor);
  const language = useSettingsStore((state) => state.language);
  const setGeneral = useSettingsStore((state) => state.setGeneral);
  const setAi = useSettingsStore((state) => state.setAi);
  const setRetrieval = useSettingsStore((state) => state.setRetrieval);
  const setEditor = useSettingsStore((state) => state.setEditor);
  const setLanguage = useSettingsStore((state) => state.setLanguage);
  const appearance = useThemeStore((state) => state.appearance);
  const setTheme = useThemeStore((state) => state.setTheme);
  const setSidebarWidth = useThemeStore((state) => state.setSidebarWidth);
  const setAiPanelWidth = useThemeStore((state) => state.setAiPanelWidth);
  const setGlassMode = useThemeStore((state) => state.setGlassMode);
  const themeHydrate = useThemeStore((state) => state.hydrate);

  useEffect(() => {
    hydrate();
    themeHydrate();
  }, [hydrate, themeHydrate]);

  const sections = useMemo<SectionMeta[]>(
    () => [
      {
        id: "general",
        label: t("settings.nav.general.title"),
        description: t("settings.nav.general.description"),
        icon: Settings2,
      },
      {
        id: "ai",
        label: t("settings.nav.ai.title"),
        description: t("settings.nav.ai.description"),
        icon: Bot,
      },
      {
        id: "retrieval",
        label: t("settings.nav.retrieval.title"),
        description: t("settings.nav.retrieval.description"),
        icon: Search,
      },
      {
        id: "editor",
        label: t("settings.nav.editor.title"),
        description: t("settings.nav.editor.description"),
        icon: Type,
      },
      {
        id: "appearance",
        label: t("settings.nav.appearance.title"),
        description: t("settings.nav.appearance.description"),
        icon: Palette,
      },
      {
        id: "language",
        label: t("settings.nav.language.title"),
        description: t("settings.nav.language.description"),
        icon: Languages,
      },
    ],
    [t],
  );

  const activeMeta = sections.find((section) => section.id === activeSection) ?? sections[0];
  const ActiveIcon = activeMeta.icon;

  const handleReset = () => {
    resetSettings();
    setTheme("light");
    setSidebarWidth(300);
    setAiPanelWidth(380);
    setGlassMode("adaptive");
    setProviderCheckMessage("");
  };

  return (
    <main className="app-page">
      <div className="app-window">
        <AppChrome mode="settings" searchLabel={activeMeta.label} />

        <div className="settings-shell">
          <aside className="settings-sidebar">
            <div className="settings-sidebar__group">
              {sections.map((section) => {
                const Icon = section.icon;
                const active = section.id === activeSection;
                return (
                  <button
                    key={section.id}
                    type="button"
                    className={`settings-nav-item ${active ? "is-active" : ""}`}
                    onClick={() => setActiveSection(section.id)}
                  >
                    <Icon className="settings-nav-item__icon" />
                    <span>{section.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="settings-sidebar__group">
              <button type="button" className="settings-nav-item" onClick={handleReset}>
                <Sparkles className="settings-nav-item__icon" />
                <span>{t("settings.reset")}</span>
              </button>
              <button type="button" className="settings-nav-item" onClick={() => navigate("/workspace")}>
                <LayoutPanelLeft className="settings-nav-item__icon" />
                <span>{t("settings.returnToWorkspace")}</span>
              </button>
            </div>
          </aside>

          <div className="settings-content">
            <header className="settings-header">
              <h1 className="settings-header__title">
                <ActiveIcon size={28} />
                {activeMeta.label}
              </h1>
              <p className="settings-header__description">{t(`settings.${activeSection}.description`)}</p>
            </header>

            <div className="settings-stack">
              {activeSection === "general" ? (
                <>
                  <SettingRow icon={FolderOpen} title={t("settings.general.defaultVaultPathLabel")} hint={t("settings.general.defaultVaultPathHint")}>
                    <TextInput value={general.defaultVaultPath} onChange={(value) => setGeneral({ defaultVaultPath: value })} placeholder="D:/Notes/Orange Research" />
                  </SettingRow>
                  <SettingRow icon={Clock3} title={t("settings.general.recentVaultLimitLabel")} hint={t("settings.general.recentVaultLimitHint")}>
                    <NumberInput value={general.recentVaultLimit} min={1} max={20} onChange={(value) => setGeneral({ recentVaultLimit: value })} />
                  </SettingRow>
                  <SettingRow icon={Sparkles} title={t("settings.general.autoOpenLastVaultLabel")} hint={t("settings.general.autoOpenLastVaultHint")}>
                    <ToggleSwitch checked={general.autoOpenLastVault} onChange={(checked) => setGeneral({ autoOpenLastVault: checked })} />
                  </SettingRow>
                </>
              ) : null}

              {activeSection === "ai" ? (
                <>
                  <SettingRow icon={Bot} title={t("settings.ai.baseUrlLabel")} hint={t("settings.ai.baseUrlHint")}>
                    <TextInput value={ai.baseUrl} onChange={(value) => setAi({ baseUrl: value })} placeholder="https://api.openai.com/v1" />
                  </SettingRow>
                  <SettingRow icon={Bot} title={t("settings.ai.apiKeyLabel")} hint={t("settings.ai.apiKeyHint")}>
                    <TextInput value={ai.apiKey} onChange={(value) => setAi({ apiKey: value })} placeholder="sk-..." type="password" />
                  </SettingRow>
                  <SettingRow icon={Bot} title={t("settings.ai.chatModelLabel")} hint={t("settings.ai.chatModelHint")}>
                    <TextInput value={ai.chatModel} onChange={(value) => setAi({ chatModel: value })} />
                  </SettingRow>
                  <SettingRow icon={Bot} title={t("settings.ai.embeddingModelLabel")} hint={t("settings.ai.embeddingModelHint")}>
                    <TextInput value={ai.embeddingModel} onChange={(value) => setAi({ embeddingModel: value })} />
                  </SettingRow>
                  <SettingRow icon={Bot} title={t("settings.ai.rerankerModelLabel")} hint={t("settings.ai.rerankerModelHint")}>
                    <TextInput value={ai.rerankerModel ?? ""} onChange={(value) => setAi({ rerankerModel: value })} placeholder={t("settings.ai.optional")} />
                  </SettingRow>
                  <SettingRow icon={SlidersHorizontal} title={t("settings.ai.timeoutLabel")} hint={t("settings.ai.timeoutHint")}>
                    <NumberInput value={ai.timeoutMs} min={5000} max={180000} step={1000} onChange={(value) => setAi({ timeoutMs: value })} />
                  </SettingRow>
                  <SettingRow icon={Sparkles} title={t("settings.ai.testConnection")} hint={providerCheckMessage || t("settings.ai.providerValid")}>
                    <button
                      type="button"
                      className="settings-inline-button"
                      onClick={() => {
                        setIsCheckingProvider(true);
                        setProviderCheckMessage("");
                        void tauri
                          .testProviderConnection(ai)
                          .then((ok) => {
                            setProviderCheckMessage(ok ? t("settings.ai.providerValid") : t("settings.ai.providerInvalid"));
                          })
                          .catch(() => {
                            setProviderCheckMessage(t("settings.ai.providerUnavailable"));
                          })
                          .finally(() => setIsCheckingProvider(false));
                      }}
                    >
                      {isCheckingProvider ? t("settings.ai.testing") : t("settings.ai.testConnection")}
                    </button>
                  </SettingRow>
                </>
              ) : null}

              {activeSection === "retrieval" ? (
                <>
                  <SettingRow icon={Search} title={t("settings.retrieval.chunkSizeLabel")} hint={t("settings.retrieval.chunkSizeHint")}>
                    <NumberInput value={retrieval.chunkSize} min={200} max={2000} step={50} onChange={(value) => setRetrieval({ chunkSize: value })} />
                  </SettingRow>
                  <SettingRow icon={Search} title={t("settings.retrieval.chunkOverlapLabel")} hint={t("settings.retrieval.chunkOverlapHint")}>
                    <NumberInput value={retrieval.chunkOverlap} min={0} max={600} step={10} onChange={(value) => setRetrieval({ chunkOverlap: value })} />
                  </SettingRow>
                  <SettingRow icon={Search} title={t("settings.retrieval.topKLabel")} hint={t("settings.retrieval.topKHint")}>
                    <NumberInput value={retrieval.topK} min={1} max={20} onChange={(value) => setRetrieval({ topK: value })} />
                  </SettingRow>
                  <SettingRow icon={Search} title={t("settings.retrieval.rerankTopKLabel")} hint={t("settings.retrieval.rerankTopKHint")}>
                    <NumberInput value={retrieval.rerankTopK} min={1} max={12} onChange={(value) => setRetrieval({ rerankTopK: value })} />
                  </SettingRow>
                </>
              ) : null}

              {activeSection === "editor" ? (
                <>
                  <SettingRow icon={Type} title={t("settings.editor.defaultModeLabel")} hint={t("settings.editor.defaultModeHint")}>
                    <SelectInput
                      value={editor.defaultMode}
                      onChange={(value) => setEditor({ defaultMode: value as EditorSettings["defaultMode"] })}
                      options={[
                        ["wysiwyg", t("editor.wysiwyg")],
                        ["source", t("editor.source")],
                        ["preview", t("editor.preview")],
                      ]}
                    />
                  </SettingRow>
                  <SettingRow icon={Clock3} title={t("settings.editor.autosaveDelayLabel")} hint={t("settings.editor.autosaveDelayHint")}>
                    <NumberInput value={editor.autosaveDelayMs} min={250} max={5000} step={50} onChange={(value) => setEditor({ autosaveDelayMs: value })} />
                  </SettingRow>
                  <SettingRow icon={Type} title={t("settings.editor.fontSizeLabel")} hint={t("settings.editor.fontSizeHint")}>
                    <NumberInput value={editor.fontSize} min={12} max={20} onChange={(value) => setEditor({ fontSize: value })} />
                  </SettingRow>
                  <SettingRow icon={Type} title={t("settings.editor.wordWrapLabel")} hint={t("settings.editor.wordWrapHint")}>
                    <ToggleSwitch checked={editor.wordWrap} onChange={(checked) => setEditor({ wordWrap: checked })} />
                  </SettingRow>
                  <SettingRow icon={Type} title={t("settings.editor.showLineNumbersLabel")} hint={t("settings.editor.showLineNumbersHint")}>
                    <ToggleSwitch checked={editor.showLineNumbers} onChange={(checked) => setEditor({ showLineNumbers: checked })} />
                  </SettingRow>
                </>
              ) : null}

              {activeSection === "appearance" ? (
                <>
                  <SettingRow icon={Palette} title={t("settings.appearance.themeLabel")} hint={t("settings.appearance.themeHint")}>
                    <div className="settings-segmented">
                      <button type="button" className={appearance.theme === "light" ? "is-active" : ""} onClick={() => setTheme("light")}>
                        <SunMedium size={16} />
                      </button>
                      <button type="button" className={appearance.theme === "dark" ? "is-active" : ""} onClick={() => setTheme("dark")}>
                        <Moon size={16} />
                      </button>
                      <button type="button" className={appearance.theme === "system" ? "is-active" : ""} onClick={() => setTheme("system")}>
                        <Monitor size={16} />
                      </button>
                    </div>
                  </SettingRow>
                  <SettingRow icon={Palette} title={t("settings.appearance.glassModeLabel")} hint={t("settings.appearance.glassModeHint")}>
                    <div className="settings-segmented">
                      {[
                        ["adaptive", t("settings.appearance.adaptive")],
                        ["always", t("settings.appearance.always")],
                        ["reduced", t("settings.appearance.reduced")],
                      ].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={appearance.glassMode === value ? "is-active" : ""}
                          onClick={() => setGlassMode(value as typeof appearance.glassMode)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                  <SettingRow icon={PanelLeft} title={t("settings.appearance.sidebarWidthLabel")} hint={t("settings.appearance.sidebarWidthHint")}>
                    <RangeInput value={appearance.sidebarWidth} min={240} max={420} onChange={setSidebarWidth} suffix="px" />
                  </SettingRow>
                  <SettingRow icon={PanelRight} title={t("settings.appearance.aiPanelWidthLabel")} hint={t("settings.appearance.aiPanelWidthHint")}>
                    <RangeInput value={appearance.aiPanelWidth} min={280} max={520} onChange={setAiPanelWidth} suffix="px" />
                  </SettingRow>
                </>
              ) : null}

              {activeSection === "language" ? (
                <>
                  <SettingRow icon={Languages} title={t("settings.language.chineseTitle")} hint={t("settings.language.chineseDescription")}>
                    <button type="button" className="settings-inline-button" onClick={() => setLanguage("zh-CN")}>
                      {language.language === "zh-CN" ? t("settings.language.selected") : t("settings.language.useThisLanguage")}
                    </button>
                  </SettingRow>
                  <SettingRow icon={Languages} title={t("settings.language.englishTitle")} hint={t("settings.language.englishDescription")}>
                    <button type="button" className="settings-inline-button" onClick={() => setLanguage("en")}>
                      {language.language === "en" ? t("settings.language.selected") : t("settings.language.useThisLanguage")}
                    </button>
                  </SettingRow>
                </>
              ) : null}
            </div>

            <div className="settings-footnote">{t("settings.footer")}</div>
          </div>
        </div>
      </div>
    </main>
  );
}

function SettingRow({
  icon: Icon,
  title,
  hint,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-card">
      <div className="settings-card__row">
        <div className="settings-card__meta">
          <span className="settings-card__icon">
            <Icon size={18} />
          </span>
          <div>
            <h3 className="settings-card__title">{title}</h3>
            <p className="settings-card__hint">{hint}</p>
          </div>
        </div>
        <div className="settings-card__control">{children}</div>
      </div>
    </section>
  );
}

function TextInput({
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="settings-input"
    />
  );
}

function NumberInput({
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(event) => onChange(Number(event.target.value) || 0)}
      className="settings-number"
    />
  );
}

function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: Array<[string, string]>;
}) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} className="settings-select">
      {options.map(([optionValue, label]) => (
        <option key={optionValue} value={optionValue}>
          {label}
        </option>
      ))}
    </select>
  );
}

function ToggleSwitch({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" className={`settings-toggle ${checked ? "is-on" : ""}`} onClick={() => onChange(!checked)}>
      <span className="settings-toggle__thumb" />
    </button>
  );
}

function RangeInput({
  value,
  min,
  max,
  onChange,
  suffix,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  suffix: string;
}) {
  return (
    <div className="settings-range">
      <input type="range" value={value} min={min} max={max} onChange={(event) => onChange(Number(event.target.value))} />
      <div className="settings-range__labels">
        <span>
          {min}
          {suffix}
        </span>
        <span>
          {value}
          {suffix}
        </span>
        <span>
          {max}
          {suffix}
        </span>
      </div>
    </div>
  );
}



