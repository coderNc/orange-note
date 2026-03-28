import type { ReactNode } from "react";
import { BookText, Moon, Search, Settings2, SunMedium } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useThemeStore } from "@/features/theme/theme-store";

interface AppChromeProps {
  mode: "workspace" | "settings";
  searchLabel: string;
  searchTitle?: string;
  searchShortcutHint?: string;
  onSearchClick?: () => void;
  actions?: ReactNode;
}

export function AppChrome({ mode, searchLabel, searchTitle, searchShortcutHint, onSearchClick, actions }: AppChromeProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const appearance = useThemeStore((state) => state.appearance);
  const setTheme = useThemeStore((state) => state.setTheme);
  const isDark = appearance.theme === "dark";
  const workspaceLabel = t("common.openWorkspace");
  const settingsLabel = t("common.openSettings");
  const themeLabel = isDark ? t("common.useLightTheme") : t("common.useDarkTheme");
  const effectiveSearchTitle = searchTitle ?? searchLabel;

  const searchContent = (
    <>
      <Search size={15} />
      <span className="app-chrome__search-text">{searchLabel}</span>
      {searchShortcutHint ? <span className="app-chrome__search-hint">{searchShortcutHint}</span> : null}
    </>
  );

  return (
    <header className="app-chrome">
      <div className="app-chrome__section">
        <button
          type="button"
          className={`app-chrome__view ${mode === "workspace" ? "is-active" : ""}`}
          onClick={() => navigate("/workspace")}
          aria-label={workspaceLabel}
          title={workspaceLabel}
        >
          <BookText size={16} />
        </button>
        <button
          type="button"
          className={`app-chrome__view ${mode === "settings" ? "is-active" : ""}`}
          onClick={() => navigate("/settings")}
          aria-label={settingsLabel}
          title={settingsLabel}
        >
          <Settings2 size={16} />
        </button>
      </div>

      {onSearchClick ? (
        <button
          type="button"
          className="app-chrome__search app-chrome__search--button"
          aria-label={effectiveSearchTitle}
          title={effectiveSearchTitle}
          onClick={onSearchClick}
        >
          {searchContent}
        </button>
      ) : (
        <div className="app-chrome__search" aria-label={effectiveSearchTitle} title={effectiveSearchTitle}>
          {searchContent}
        </div>
      )}

      <div className="app-chrome__section">
        {actions}
        <button
          type="button"
          className="app-chrome__icon"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          aria-label={themeLabel}
          title={themeLabel}
        >
          {isDark ? <SunMedium size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
