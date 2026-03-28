import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, FileText, Folder, MoreHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useVaultStore } from "@/features/vault/vault-store";
import type { NoteTreeNode } from "@/shared/contracts";

const FILE_TREE_EXPANDED_PREFIX = "orange-note.file-tree.expanded";
const AUTO_EXPAND_DELAY_MS = 420;

type MenuTarget = {
  kind: "file" | "folder";
  path: string;
  name: string;
  x: number;
  y: number;
};

type DragTarget = {
  kind: "file" | "folder";
  path: string;
  name: string;
};

function countFiles(node: NoteTreeNode): number {
  if (node.kind === "file") {
    return 1;
  }

  return node.children?.reduce((total, child) => total + countFiles(child), 0) ?? 0;
}

function parentPathFromNodePath(path: string) {
  const normalized = path.replace(/\\/g, "/");
  const slashIndex = normalized.lastIndexOf("/");
  return slashIndex >= 0 ? normalized.slice(0, slashIndex) : "";
}

function fileTreeStorageKey(vaultPath?: string | null) {
  return `${FILE_TREE_EXPANDED_PREFIX}:${vaultPath ?? "default"}`;
}

function collectFolderPaths(nodes: NoteTreeNode[]): string[] {
  const paths: string[] = [];

  const visit = (items: NoteTreeNode[]) => {
    for (const item of items) {
      if (item.kind === "folder") {
        paths.push(item.path);
        if (item.children?.length) {
          visit(item.children);
        }
      }
    }
  };

  visit(nodes);
  return paths;
}

function ancestorFolderPaths(notePath: string | null) {
  if (!notePath) {
    return [] as string[];
  }

  const normalized = notePath.replace(/\\/g, "/");
  const parts = normalized.split("/");
  const ancestors: string[] = [];
  for (let index = 0; index < parts.length - 1; index += 1) {
    ancestors.push(parts.slice(0, index + 1).join("/"));
  }
  return ancestors;
}

function normalizeNoteDestination(input: string) {
  const trimmed = input.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!trimmed) {
    return "";
  }

  const segments = trimmed.split("/");
  const fileName = segments.pop() ?? "";
  const normalizedFileName = fileName.endsWith(".md") ? fileName : `${fileName}.md`;
  return [...segments, normalizedFileName].filter(Boolean).join("/");
}

function normalizeFolderDestination(input: string) {
  return input.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function isWithinPath(path: string, folderPath: string) {
  return path === folderPath || path.startsWith(`${folderPath}/`);
}

function movePathToFolder(item: DragTarget, folderPath: string) {
  return folderPath ? `${folderPath}/${item.name}` : item.name;
}

function canDropIntoFolder(draggingItem: DragTarget | null, folderPath: string) {
  if (!draggingItem) {
    return false;
  }

  if (draggingItem.kind === "folder" && isWithinPath(folderPath, draggingItem.path)) {
    return false;
  }

  return movePathToFolder(draggingItem, folderPath) !== draggingItem.path;
}

interface FileTreeProps {
  onCreateNote?: (parentPath?: string) => void | Promise<void>;
  onCreateFolder?: (parentPath?: string) => void | Promise<void>;
  onRenameNote?: (fromPath: string, toPath: string) => void | Promise<void>;
  onMoveNote?: (fromPath: string, toPath: string) => void | Promise<void>;
  onDeleteNote?: (notePath: string) => void | Promise<void>;
  onRenameFolder?: (fromPath: string, toPath: string) => void | Promise<void>;
  onMoveFolder?: (fromPath: string, toPath: string) => void | Promise<void>;
  onDeleteFolder?: (folderPath: string) => void | Promise<void>;
}

export function FileTree({
  onCreateNote,
  onCreateFolder,
  onRenameNote,
  onMoveNote,
  onDeleteNote,
  onRenameFolder,
  onMoveFolder,
  onDeleteFolder,
}: FileTreeProps) {
  const { t } = useTranslation();
  const tree = useVaultStore((state) => state.tree);
  const activeVault = useVaultStore((state) => state.activeVault);
  const selectedNotePath = useVaultStore((state) => state.selectedNotePath);
  const selectNote = useVaultStore((state) => state.selectNote);
  const folderPaths = useMemo(() => collectFolderPaths(tree), [tree]);
  const [expandedPaths, setExpandedPaths] = useState<string[]>([]);
  const [menuTarget, setMenuTarget] = useState<MenuTarget | null>(null);
  const [draggingItem, setDraggingItem] = useState<DragTarget | null>(null);
  const [dropTargetPath, setDropTargetPath] = useState<string | "root" | null>(null);
  const expandTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const storageKey = fileTreeStorageKey(activeVault?.path);
    const fallback = folderPaths;

    if (typeof window === "undefined") {
      setExpandedPaths(fallback);
      return;
    }

    try {
      const raw = window.localStorage.getItem(storageKey);
      const stored = raw ? (JSON.parse(raw) as string[]) : [];
      const allowed = new Set(folderPaths);
      const next = (stored.length ? stored : fallback).filter((path) => allowed.has(path));
      setExpandedPaths(Array.from(new Set([...next, ...ancestorFolderPaths(selectedNotePath)])));
    } catch {
      setExpandedPaths(Array.from(new Set([...fallback, ...ancestorFolderPaths(selectedNotePath)])));
    }
  }, [activeVault?.path, folderPaths, selectedNotePath]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(fileTreeStorageKey(activeVault?.path), JSON.stringify(expandedPaths));
  }, [activeVault?.path, expandedPaths]);

  useEffect(() => {
    if (!menuTarget) {
      return;
    }

    const handleClose = () => setMenuTarget(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuTarget(null);
      }
    };

    window.addEventListener("click", handleClose);
    window.addEventListener("contextmenu", handleClose);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleClose);
    return () => {
      window.removeEventListener("click", handleClose);
      window.removeEventListener("contextmenu", handleClose);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleClose);
    };
  }, [menuTarget]);

  useEffect(() => {
    const clearDragState = () => {
      setDraggingItem(null);
      setDropTargetPath(null);
      if (expandTimerRef.current !== null) {
        window.clearTimeout(expandTimerRef.current);
        expandTimerRef.current = null;
      }
    };

    window.addEventListener("dragend", clearDragState);
    window.addEventListener("drop", clearDragState);
    return () => {
      window.removeEventListener("dragend", clearDragState);
      window.removeEventListener("drop", clearDragState);
    };
  }, []);

  const toggleFolder = (folderPath: string) => {
    setExpandedPaths((current) =>
      current.includes(folderPath)
        ? current.filter((path) => path !== folderPath)
        : [...current, folderPath],
    );
  };

  const ensureFolderExpandedSoon = (folderPath: string) => {
    if (expandTimerRef.current !== null) {
      window.clearTimeout(expandTimerRef.current);
    }

    expandTimerRef.current = window.setTimeout(() => {
      setExpandedPaths((current) => (current.includes(folderPath) ? current : [...current, folderPath]));
      expandTimerRef.current = null;
    }, AUTO_EXPAND_DELAY_MS);
  };

  const clearExpandTimer = () => {
    if (expandTimerRef.current !== null) {
      window.clearTimeout(expandTimerRef.current);
      expandTimerRef.current = null;
    }
  };

  const openMenu = (event: ReactMouseEvent, target: MenuTarget) => {
    event.preventDefault();
    event.stopPropagation();
    setMenuTarget({
      ...target,
      x: Math.min(event.clientX, window.innerWidth - 220),
      y: Math.min(event.clientY, window.innerHeight - 260),
    });
  };

  const handleRootDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!draggingItem) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    clearExpandTimer();
    setDropTargetPath("root");
  };

  const handleRootDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!draggingItem) {
      return;
    }

    event.preventDefault();
    clearExpandTimer();
    setDropTargetPath(null);

    const nextPath = movePathToFolder(draggingItem, "");
    if (nextPath === draggingItem.path) {
      setDraggingItem(null);
      return;
    }

    if (draggingItem.kind === "folder") {
      void onMoveFolder?.(draggingItem.path, nextPath);
    } else {
      void onMoveNote?.(draggingItem.path, nextPath);
    }

    setDraggingItem(null);
  };

  if (tree.length === 0) {
    return (
      <div className="mx-3 my-3 rounded-xl border border-dashed border-[var(--border)] px-3 py-4 text-sm text-[var(--muted)]">
        {t("vaultTree.empty")}
      </div>
    );
  }

  return (
    <>
      <div
        className={`px-2 py-2 ${dropTargetPath === "root" ? "rounded-lg bg-[var(--surface-subtle)] ring-1 ring-[var(--border-strong)]" : ""}`}
        onDragOver={handleRootDragOver}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
            return;
          }
          if (dropTargetPath === "root") {
            setDropTargetPath(null);
          }
        }}
        onDrop={handleRootDrop}
      >
        {draggingItem ? (
          <div className={`mb-2 rounded-lg border px-3 py-2 text-xs ${dropTargetPath === "root" ? "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)]" : "border-dashed border-[var(--border)] text-[var(--muted-foreground)]"}`}>
            {dropTargetPath === "root" ? t("workspace.moveToRootHint") : t("workspace.dragMoveHint")}
          </div>
        ) : null}

        {tree.map((node) => (
          <TreeNode
            key={node.id}
            node={node}
            expandedPaths={expandedPaths}
            onToggleFolder={toggleFolder}
            onEnsureFolderExpandedSoon={ensureFolderExpandedSoon}
            onClearExpandTimer={clearExpandTimer}
            onOpenMenu={openMenu}
            draggingItem={draggingItem}
            dropTargetPath={dropTargetPath}
            onDraggingItemChange={setDraggingItem}
            onDropTargetPathChange={setDropTargetPath}
            selectedNotePath={selectedNotePath}
            onSelectNote={selectNote}
            onMoveNote={onMoveNote}
            onMoveFolder={onMoveFolder}
          />
        ))}
      </div>

      {menuTarget ? (
        <div
          className="fixed z-50 min-w-[180px] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-[0_18px_48px_rgba(15,23,42,0.16)]"
          style={{ left: menuTarget.x, top: menuTarget.y }}
          onClick={(event) => event.stopPropagation()}
        >
          {menuTarget.kind === "folder" ? (
            <>
              <MenuButton
                label={t("vaultTree.newNote")}
                onClick={() => {
                  setMenuTarget(null);
                  void onCreateNote?.(menuTarget.path);
                }}
              />
              <MenuButton
                label={t("vaultTree.newFolder")}
                onClick={() => {
                  setMenuTarget(null);
                  void onCreateFolder?.(menuTarget.path);
                }}
              />
              <MenuButton
                label={t("vaultTree.renameFolder")}
                onClick={() => {
                  setMenuTarget(null);
                  const nextName = window.prompt(t("workspace.renameFolderPrompt"), menuTarget.name);
                  if (!nextName) return;
                  const trimmed = normalizeFolderDestination(nextName);
                  if (!trimmed || trimmed === menuTarget.name) return;
                  const parentPath = parentPathFromNodePath(menuTarget.path);
                  const nextPath = parentPath ? `${parentPath}/${trimmed}` : trimmed;
                  void onRenameFolder?.(menuTarget.path, nextPath);
                }}
              />
              <MenuButton
                label={t("vaultTree.move")}
                onClick={() => {
                  setMenuTarget(null);
                  const nextPath = window.prompt(t("workspace.moveFolderPrompt"), menuTarget.path);
                  if (!nextPath) return;
                  const normalized = normalizeFolderDestination(nextPath);
                  if (!normalized || normalized === menuTarget.path) return;
                  void onMoveFolder?.(menuTarget.path, normalized);
                }}
              />
              <MenuButton
                label={t("vaultTree.deleteFolder")}
                destructive
                onClick={() => {
                  setMenuTarget(null);
                  const confirmed = window.confirm(t("workspace.deleteFolderConfirm", { name: menuTarget.name }));
                  if (!confirmed) return;
                  void onDeleteFolder?.(menuTarget.path);
                }}
              />
            </>
          ) : (
            <>
              <MenuButton
                label={t("vaultTree.rename")}
                onClick={() => {
                  setMenuTarget(null);
                  const nextName = window.prompt(t("workspace.renamePrompt"), menuTarget.name);
                  if (!nextName) return;
                  const normalized = normalizeNoteDestination(nextName.includes("/") ? nextName : nextName.trim());
                  if (!normalized) return;
                  const parentPath = parentPathFromNodePath(menuTarget.path);
                  const currentFileName = menuTarget.name;
                  const nextPath = nextName.includes("/")
                    ? normalized
                    : parentPath
                      ? `${parentPath}/${normalized}`
                      : normalized;
                  if (nextPath === menuTarget.path || (!nextName.includes("/") && normalized === currentFileName)) return;
                  void onRenameNote?.(menuTarget.path, nextPath);
                }}
              />
              <MenuButton
                label={t("vaultTree.move")}
                onClick={() => {
                  setMenuTarget(null);
                  const nextPath = window.prompt(t("workspace.moveNotePrompt"), menuTarget.path);
                  if (!nextPath) return;
                  const normalized = normalizeNoteDestination(nextPath);
                  if (!normalized || normalized === menuTarget.path) return;
                  void onMoveNote?.(menuTarget.path, normalized);
                }}
              />
              <MenuButton
                label={t("vaultTree.delete")}
                destructive
                onClick={() => {
                  setMenuTarget(null);
                  const confirmed = window.confirm(t("workspace.deleteConfirm", { name: menuTarget.name }));
                  if (!confirmed) return;
                  void onDeleteNote?.(menuTarget.path);
                }}
              />
            </>
          )}
        </div>
      ) : null}
    </>
  );
}

function MenuButton({ label, destructive = false, onClick }: { label: string; destructive?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`flex h-9 w-full items-center rounded-lg px-3 text-left text-sm transition-colors ${
        destructive
          ? "text-[var(--danger)] hover:bg-[rgba(220,38,38,0.08)]"
          : "text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
      }`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

interface TreeNodeProps {
  node: NoteTreeNode;
  expandedPaths: string[];
  onToggleFolder: (folderPath: string) => void;
  onEnsureFolderExpandedSoon: (folderPath: string) => void;
  onClearExpandTimer: () => void;
  onOpenMenu: (event: ReactMouseEvent, target: MenuTarget) => void;
  draggingItem: DragTarget | null;
  dropTargetPath: string | "root" | null;
  onDraggingItemChange: (item: DragTarget | null) => void;
  onDropTargetPathChange: (path: string | "root" | null) => void;
  selectedNotePath: string | null;
  onSelectNote: (path: string) => void;
  onMoveNote?: (fromPath: string, toPath: string) => void | Promise<void>;
  onMoveFolder?: (fromPath: string, toPath: string) => void | Promise<void>;
}

function TreeNode({
  node,
  expandedPaths,
  onToggleFolder,
  onEnsureFolderExpandedSoon,
  onClearExpandTimer,
  onOpenMenu,
  draggingItem,
  dropTargetPath,
  onDraggingItemChange,
  onDropTargetPathChange,
  selectedNotePath,
  onSelectNote,
  onMoveNote,
  onMoveFolder,
}: TreeNodeProps) {
  const { t } = useTranslation();
  const isSelected = node.kind === "file" && node.path === selectedNotePath;

  if (node.kind === "folder") {
    const fileCount = countFiles(node);
    const isExpanded = expandedPaths.includes(node.path);
    const isDropTarget = dropTargetPath === node.path;

    const handleDragStart = (event: ReactDragEvent<HTMLDivElement>) => {
      const item: DragTarget = { kind: "folder", path: node.path, name: node.name };
      onDraggingItemChange(item);
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", node.path);
    };

    const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
      if (!canDropIntoFolder(draggingItem, node.path)) {
        return;
      }

      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      onDropTargetPathChange(node.path);
      if (!isExpanded) {
        onEnsureFolderExpandedSoon(node.path);
      }
    };

    const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
      if (!draggingItem) {
        return;
      }

      event.preventDefault();
      onClearExpandTimer();
      onDropTargetPathChange(null);

      if (!canDropIntoFolder(draggingItem, node.path)) {
        onDraggingItemChange(null);
        return;
      }

      const nextPath = movePathToFolder(draggingItem, node.path);
      if (draggingItem.kind === "folder") {
        void onMoveFolder?.(draggingItem.path, nextPath);
      } else {
        void onMoveNote?.(draggingItem.path, nextPath);
      }

      onDraggingItemChange(null);
    };

    return (
      <div className="mb-1">
        <div
          className={`group flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-subtle)] ${
            isDropTarget ? "bg-[var(--surface-subtle)] ring-1 ring-[var(--border-strong)]" : ""
          }`}
          onContextMenu={(event) => onOpenMenu(event, { kind: "folder", path: node.path, name: node.name, x: 0, y: 0 })}
          draggable
          onDragStart={handleDragStart}
          onDragEnd={() => {
            onDraggingItemChange(null);
            onDropTargetPathChange(null);
            onClearExpandTimer();
          }}
          onDragOver={handleDragOver}
          onDragLeave={(event) => {
            if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
              return;
            }
            if (dropTargetPath === node.path) {
              onDropTargetPathChange(null);
            }
            onClearExpandTimer();
          }}
          onDrop={handleDrop}
        >
          <button
            type="button"
            onClick={() => onToggleFolder(node.path)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
            aria-expanded={isExpanded}
          >
            {isExpanded ? <ChevronDown className="h-4 w-4 text-[var(--muted-foreground)]" /> : <ChevronRight className="h-4 w-4 text-[var(--muted-foreground)]" />}
            <Folder className="h-4 w-4 text-[var(--muted)]" />
            <span className="truncate">{node.name}</span>
            <span className="ml-auto text-[11px] text-[var(--muted-foreground)]">{t("vaultTree.files", { count: fileCount })}</span>
          </button>
          {draggingItem && isDropTarget ? <span className="text-[11px] text-[var(--muted-foreground)]">{t("workspace.dropIntoFolderHint")}</span> : null}
          <button
            type="button"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-[var(--muted-foreground)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
            aria-label={t("vaultTree.more")}
            title={t("vaultTree.more")}
            onClick={(event) => onOpenMenu(event, { kind: "folder", path: node.path, name: node.name, x: 0, y: 0 })}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
        {isExpanded ? (
          <div className="ml-3 border-l border-[var(--border)] pl-2">
            {node.children?.map((child) => (
              <TreeNode
                key={child.id}
                node={child}
                expandedPaths={expandedPaths}
                onToggleFolder={onToggleFolder}
                onEnsureFolderExpandedSoon={onEnsureFolderExpandedSoon}
                onClearExpandTimer={onClearExpandTimer}
                onOpenMenu={onOpenMenu}
                draggingItem={draggingItem}
                dropTargetPath={dropTargetPath}
                onDraggingItemChange={onDraggingItemChange}
                onDropTargetPathChange={onDropTargetPathChange}
                selectedNotePath={selectedNotePath}
                onSelectNote={onSelectNote}
                onMoveNote={onMoveNote}
                onMoveFolder={onMoveFolder}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  const handleDragStart = (event: ReactDragEvent<HTMLDivElement>) => {
    const item: DragTarget = { kind: "file", path: node.path, name: node.name };
    onDraggingItemChange(item);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", node.path);
  };

  return (
    <div
      className={`group flex h-9 w-full items-center gap-2 rounded-lg px-2 text-sm transition-colors ${
        isSelected ? "bg-[var(--accent-soft)] text-[var(--foreground)]" : "text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
      }`}
      onContextMenu={(event) => onOpenMenu(event, { kind: "file", path: node.path, name: node.name, x: 0, y: 0 })}
      draggable
      onDragStart={handleDragStart}
      onDragEnd={() => {
        onDraggingItemChange(null);
        onDropTargetPathChange(null);
        onClearExpandTimer();
      }}
    >
      <button type="button" onClick={() => onSelectNote(node.path)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <FileText className="h-4 w-4 shrink-0 text-[var(--muted)]" />
        <span className="truncate">{node.name}</span>
      </button>
      <button
        type="button"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-[var(--muted-foreground)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
        aria-label={t("vaultTree.more")}
        title={t("vaultTree.more")}
        onClick={(event) => onOpenMenu(event, { kind: "file", path: node.path, name: node.name, x: 0, y: 0 })}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
