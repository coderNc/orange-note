import { Clock3, FolderOpen } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { VaultMeta } from "@/shared/contracts";

interface RecentVaultListProps {
  vaults: VaultMeta[];
  onOpenVault: (vaultId: string) => void;
  compact?: boolean;
}

function formatOpenedAt(iso: string) {
  const value = new Date(iso);
  if (Number.isNaN(value.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(value);
}

export function RecentVaultList({ vaults, onOpenVault, compact = false }: RecentVaultListProps) {
  const { t } = useTranslation();

  if (vaults.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 px-4 py-6 text-sm text-[var(--muted)]">
        {t("recentVaults.empty")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {vaults.map((vault) => {
        const openedAt = formatOpenedAt(vault.openedAt);
        return (
          <button
            key={vault.id}
            type="button"
            onClick={() => onOpenVault(vault.id)}
            className={`group w-full rounded-3xl border border-[var(--border)] bg-white/80 text-left transition-transform duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] ${
              compact ? "p-3" : "p-4"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-[var(--foreground)]">
                  <FolderOpen className="h-4 w-4 text-[var(--accent)]" />
                  <span className="truncate">{vault.name}</span>
                </div>
                <div className="mt-2 truncate text-xs text-[var(--muted)]">{vault.path}</div>
                <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-[11px] font-medium text-[var(--foreground)]">
                  <Clock3 className="h-3 w-3 text-[var(--accent)]" />
                  {t("recentVaults.notes", { count: vault.noteCount })}
                  <span className="text-[var(--muted)]">{openedAt ?? t("recentVaults.justNow")}</span>
                </div>
              </div>
              <span className="rounded-full border border-[var(--border)] bg-white px-3 py-1 text-[11px] font-medium text-[var(--accent)]">
                {t("recentVaults.open")}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}