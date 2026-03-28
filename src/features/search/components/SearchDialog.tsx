import { FileText, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSettingsStore } from "@/features/settings/settings-store";
import { useVaultStore } from "@/features/vault/vault-store";
import type { SearchHit } from "@/shared/contracts";
import { tauri } from "@/shared/tauri";

interface SearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function fileNameFromPath(path: string) {
  return path.split(/[\\/]/).at(-1) ?? path;
}

export function SearchDialog({ open, onOpenChange }: SearchDialogProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const retrieval = useSettingsStore((state) => state.retrieval);
  const selectNote = useVaultStore((state) => state.selectNote);
  const activeVault = useVaultStore((state) => state.activeVault);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const hasQuery = query.trim().length > 0;
  const activeHit = hits[activeIndex] ?? hits[0] ?? null;
  const resultMeta = isSearching ? t("searchPanel.searching") : t("searchPanel.results", { count: hits.length });

  useEffect(() => {
    if (!open) {
      setQuery("");
      setHits([]);
      setActiveIndex(0);
      setIsSearching(false);
      return;
    }

    const timer = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const normalized = query.trim();
    if (!normalized) {
      setHits([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      void tauri
        .searchNotes(normalized, retrieval)
        .then((nextHits) => {
          if (!cancelled) {
            setHits(nextHits);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHits([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsSearching(false);
          }
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, retrieval]);

  useEffect(() => {
    setActiveIndex((current) => Math.min(current, Math.max(hits.length - 1, 0)));
    if (hasQuery) {
      setActiveIndex(0);
    }
  }, [hasQuery, hits.length]);

  const openHit = useCallback(
    (hit: SearchHit | null) => {
      if (!hit) {
        return;
      }
      selectNote(hit.notePath);
      onOpenChange(false);
    },
    [onOpenChange, selectNote],
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onOpenChange(false);
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((current) => Math.min(current + 1, Math.max(hits.length - 1, 0)));
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((current) => Math.max(current - 1, 0));
        return;
      }
      if (event.key === "Enter" && activeHit) {
        event.preventDefault();
        openHit(activeHit);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeHit, hits.length, onOpenChange, open, openHit]);

  const body = useMemo(() => {
    if (!hasQuery) {
      return (
        <div className="search-dialog__empty">
          <div className="search-dialog__empty-icon">
            <Search size={28} />
          </div>
          <div className="search-dialog__empty-title">{t("searchPanel.startTitle")}</div>
          <div className="search-dialog__empty-hint">{activeVault ? t("searchPanel.startHint") : t("workspace.noVault")}</div>
        </div>
      );
    }

    if (!isSearching && hits.length === 0) {
      return (
        <div className="search-dialog__empty">
          <div className="search-dialog__empty-icon">
            <FileText size={28} />
          </div>
          <div className="search-dialog__empty-title">{t("searchPanel.noMatches")}</div>
          <div className="search-dialog__empty-hint">{t("searchPanel.refine")}</div>
        </div>
      );
    }

    return (
      <div className="search-dialog__list">
        {hits.map((hit, index) => {
          const active = index === activeIndex;
          return (
            <button
              key={`${hit.notePath}-${hit.line ?? 0}-${index}`}
              type="button"
              className={`search-dialog__item ${active ? "is-active" : ""}`}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => openHit(hit)}
            >
              <div className="search-dialog__item-main">
                <div className="search-dialog__item-title">{fileNameFromPath(hit.title || hit.notePath)}</div>
                <div className="search-dialog__item-excerpt">{hit.excerpt || hit.notePath}</div>
              </div>
              <div className="search-dialog__item-meta">
                <div className="search-dialog__item-path">{hit.notePath}</div>
                <div className="search-dialog__item-line">
                  {typeof hit.line === "number" ? t("searchPanel.line", { line: hit.line }) : t("searchPanel.pathMatch")}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    );
  }, [activeIndex, activeVault, hasQuery, hits, isSearching, openHit, t]);

  if (!open) {
    return null;
  }

  return (
    <div className="search-dialog__overlay" role="dialog" aria-modal="true" aria-label={t("searchPanel.dialogAriaLabel")} onMouseDown={() => onOpenChange(false)}>
      <div className="search-dialog glass-panel" onMouseDown={(event) => event.stopPropagation()}>
        <div className="search-dialog__header">
          <label className="search-dialog__input-shell">
            <Search className="search-dialog__input-icon" size={18} />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchPanel.dialogPlaceholder")}
              aria-label={t("searchPanel.dialogAriaLabel")}
              className="search-dialog__input"
            />
          </label>

          <div className="search-dialog__summary">
            <span>{resultMeta}</span>
            <span className="search-dialog__scope">{activeVault?.name ?? t("workspace.noVault")}</span>
          </div>
        </div>

        <div className="search-dialog__body">{body}</div>
      </div>
    </div>
  );
}
