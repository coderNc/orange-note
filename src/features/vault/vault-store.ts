import { create } from "zustand";
import { mockTree, mockVaults } from "@/shared/mock-data";
import type { NoteTreeNode, VaultMeta } from "@/shared/contracts";
import { tauri } from "@/shared/tauri";
import { useSettingsStore } from "@/features/settings/settings-store";

function firstFilePath(tree: NoteTreeNode[]) {
  const visit = (nodes: NoteTreeNode[]): string | null => {
    for (const node of nodes) {
      if (node.kind === "file") {
        return node.path;
      }
      if (node.children?.length) {
        const nested = visit(node.children);
        if (nested) {
          return nested;
        }
      }
    }
    return null;
  };

  return visit(tree);
}

function trimRecentVaults(vaults: VaultMeta[], limit: number) {
  return vaults.slice(0, Math.max(1, limit));
}

async function loadTreeForVault(vault: VaultMeta | null) {
  if (!vault) {
    return mockTree;
  }

  try {
    const tree = await tauri.listNoteTree(vault.path);
    return tree.length ? tree : mockTree;
  } catch {
    return mockTree;
  }
}

interface VaultState {
  recentVaults: VaultMeta[];
  activeVault: VaultMeta | null;
  tree: NoteTreeNode[];
  selectedNotePath: string | null;
  initialize: () => Promise<void>;
  openVault: (vaultId?: string, explicitPath?: string) => Promise<void>;
  selectNote: (notePath: string) => void;
  refreshTree: (vaultPath?: string) => Promise<void>;
}

export const useVaultStore = create<VaultState>((set, get) => ({
  recentVaults: [],
  activeVault: null,
  tree: [],
  selectedNotePath: null,
  initialize: async () => {
    const settings = useSettingsStore.getState().general;

    try {
      const recentVaults = trimRecentVaults(await tauri.listRecentVaults(), settings.recentVaultLimit);
      const startupPath = settings.autoOpenLastVault
        ? recentVaults[0]?.path ?? settings.defaultVaultPath
        : settings.defaultVaultPath || recentVaults[0]?.path;
      const activeVault = startupPath
        ? await tauri.openVault(startupPath).catch(() => recentVaults[0] ?? mockVaults[0] ?? null)
        : recentVaults[0] ?? mockVaults[0] ?? null;
      const tree = await loadTreeForVault(activeVault);
      const mergedRecentVaults = trimRecentVaults(
        activeVault
          ? [activeVault, ...recentVaults.filter((item) => item.path !== activeVault.path)]
          : recentVaults.length
            ? recentVaults
            : mockVaults,
        settings.recentVaultLimit,
      );
      set({
        recentVaults: mergedRecentVaults,
        activeVault,
        tree,
        selectedNotePath: firstFilePath(tree),
      });
    } catch {
      const fallbackVaults = trimRecentVaults(mockVaults, settings.recentVaultLimit);
      set({
        recentVaults: fallbackVaults,
        activeVault: fallbackVaults[0] ?? null,
        tree: mockTree,
        selectedNotePath: firstFilePath(mockTree),
      });
    }
  },
  openVault: async (vaultId, explicitPath) => {
    const recentVaultLimit = useSettingsStore.getState().general.recentVaultLimit;
    const existing = vaultId
      ? get().recentVaults.find((item) => item.id === vaultId) ?? null
      : null;

    try {
      const opened = await tauri.openVault(explicitPath ?? existing?.path);
      const tree = await loadTreeForVault(opened);
      const recentVaults = trimRecentVaults([opened, ...get().recentVaults.filter((item) => item.path !== opened.path)], recentVaultLimit);
      set({
        recentVaults,
        activeVault: opened,
        tree,
        selectedNotePath: firstFilePath(tree),
      });
      return;
    } catch {
      const fallback = existing ?? get().recentVaults[0] ?? mockVaults[0] ?? null;
      const tree = await loadTreeForVault(fallback);
      set({
        activeVault: fallback,
        tree,
        selectedNotePath: firstFilePath(tree),
      });
    }
  },
  selectNote: (notePath) => set({ selectedNotePath: notePath }),
  refreshTree: async (vaultPath) => {
    const activeVault = vaultPath
      ? await tauri.openVault(vaultPath).catch(() => get().activeVault)
      : get().activeVault;
    const tree = await loadTreeForVault(activeVault ?? null);
    set({
      activeVault: activeVault ?? get().activeVault,
      tree,
      selectedNotePath: get().selectedNotePath ?? firstFilePath(tree),
    });
  },
}));
