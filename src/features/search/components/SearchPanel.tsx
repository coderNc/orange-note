import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSettingsStore } from "@/features/settings/settings-store";
import { useVaultStore } from "@/features/vault/vault-store";
import type { SearchHit } from "@/shared/contracts";
import { tauri } from "@/shared/tauri";

function fileNameFromPath(path: string) {
  return path.split(/[\\/]/).at(-1) ?? path;
}

export function SearchPanel() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const selectNote = useVaultStore((state) => state.selectNote);
  const retrieval = useSettingsStore((state) => state.retrieval);

  const firstHit = useMemo(() => hits[0] ?? null, [hits]);

  useEffect(() => {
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
  }, [query, retrieval]);

  const openFirstHit = () => {
    if (firstHit) {
      selectNote(firstHit.notePath);
    }
  };

  return (
    <div className="border-b border-[var(--border)] px-3 py-3">
      <label className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 text-sm text-[var(--muted)]">
        <Search className="h-4 w-4 text-[var(--muted-foreground)]" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              openFirstHit();
            }
          }}
          placeholder={t("searchPanel.placeholder")}
          className="w-full bg-transparent text-[var(--foreground)] outline-none placeholder:text-[var(--muted-foreground)]"
        />
      </label>

      {query.trim() ? (
        <div className="mt-3 space-y-2">
          {hits.map((hit) => (
            <button
              key={`${hit.notePath}-${hit.line ?? 0}`}
              type="button"
              onClick={() => selectNote(hit.notePath)}
              className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left"
            >
              <div className="truncate text-sm font-medium text-[var(--foreground)]">{fileNameFromPath(hit.title || hit.notePath)}</div>
              <div className="mt-1 truncate text-[11px] text-[var(--muted-foreground)]">{hit.notePath}</div>
            </button>
          ))}

          {isSearching ? <div className="px-1 text-xs text-[var(--muted)]">{t("searchPanel.searching")}</div> : null}
          {!isSearching && hits.length === 0 ? <div className="px-1 text-xs text-[var(--muted)]">{t("searchPanel.noMatches")}</div> : null}
        </div>
      ) : null}
    </div>
  );
}


