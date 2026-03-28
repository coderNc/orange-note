import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Command, FolderOpen, FolderPlus, ImagePlus, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Plus, RefreshCw, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AppChrome } from "@/components/AppChrome";
import { CurrentNoteCopilotPanel } from "@/features/ai";
import { EditorWorkspace } from "@/features/editor";
import type { EditorDocument } from "@/features/editor";
import { SearchDialog } from "@/features/search/components/SearchDialog";
import { SearchPanel } from "@/features/search/components/SearchPanel";
import { useThemeStore } from "@/features/theme/theme-store";
import { useSettingsStore } from "@/features/settings/settings-store";
import { FileTree } from "@/features/vault/components/FileTree";
import { useVaultStore } from "@/features/vault/vault-store";
import { vaultShellStyle } from "@/features/vault/vault-theme";
import type { NoteTreeNode, SuggestedEdit } from "@/shared/contracts";
import { tauri } from "@/shared/tauri";

function fileNameFromPath(path: string) {
  return path.split(/[\\/]/).at(-1) ?? path;
}

function parentPathFromNotePath(path: string | null) {
  if (!path) {
    return "";
  }

  const normalized = path.replace(/\\/g, "/");
  const slashIndex = normalized.lastIndexOf("/");
  return slashIndex >= 0 ? normalized.slice(0, slashIndex) : "";
}

function firstFilePath(tree: NoteTreeNode[]): string | null {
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

function replacePathPrefix(path: string, fromPath: string, toPath: string) {
  if (path === fromPath) {
    return toPath;
  }
  if (path.startsWith(`${fromPath}/`)) {
    return `${toPath}${path.slice(fromPath.length)}`;
  }
  return path;
}

function isWithinPath(path: string, folderPath: string) {
  return path === folderPath || path.startsWith(`${folderPath}/`);
}

export function WorkspacePage() {
  const { t } = useTranslation();
  const appearance = useThemeStore((state) => state.appearance);
  const retrieval = useSettingsStore((state) => state.retrieval);
  const activeVault = useVaultStore((state) => state.activeVault);
  const selectedNotePath = useVaultStore((state) => state.selectedNotePath);
  const openVault = useVaultStore((state) => state.openVault);
  const selectNote = useVaultStore((state) => state.selectNote);
  const refreshTree = useVaultStore((state) => state.refreshTree);
  const [documents, setDocuments] = useState<EditorDocument[]>([]);
  const [editorActiveDocument, setEditorActiveDocument] = useState<Pick<EditorDocument, "id" | "notePath" | "title"> | null>(null);
  const [incomingSuggestedEdit, setIncomingSuggestedEdit] = useState<SuggestedEdit | null>(null);
  const [incomingSuggestedEditToken, setIncomingSuggestedEditToken] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState(t("workspace.statusReady"));
  const [leftSidebarHidden, setLeftSidebarHidden] = useState(false);
  const [rightSidebarHidden, setRightSidebarHidden] = useState(false);
  const [showOutline, setShowOutline] = useState(true);
  const [commandPaletteRequestToken, setCommandPaletteRequestToken] = useState(0);
  const [searchDialogOpen, setSearchDialogOpen] = useState(false);

  useEffect(() => {
    setStatusMessage(t("workspace.statusReady"));
  }, [t]);

  useEffect(() => {
    setDocuments([]);
    setEditorActiveDocument(null);
  }, [activeVault?.path]);

  useEffect(() => {
    if (!selectedNotePath) {
      return;
    }

    const existing = documents.find((document) => document.notePath === selectedNotePath);
    if (existing) {
      return;
    }

    let cancelled = false;
    void tauri
      .readNote(selectedNotePath)
      .then((content) => {
        if (cancelled) {
          return;
        }
        setDocuments((current) => [
          ...current,
          {
            id: `tab-${selectedNotePath}`,
            notePath: selectedNotePath,
            title: fileNameFromPath(selectedNotePath),
            content,
            isDirty: false,
            mode: "wysiwyg",
            updatedAt: new Date().toISOString(),
          },
        ]);
      })
      .catch(() => {
        if (!cancelled) {
          setStatusMessage(t("workspace.readFallback"));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [documents, selectedNotePath, t]);

  const activeDocument = useMemo(() => {
    if (selectedNotePath) {
      return documents.find((document) => document.notePath === selectedNotePath) ?? documents[0];
    }
    return documents[0];
  }, [documents, selectedNotePath]);

  const shellActiveDocument = editorActiveDocument ?? activeDocument;

  const handlePickVault = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: t("welcome.openVault"),
      });
      if (typeof selected === "string" && selected) {
        await openVault(undefined, selected);
      } else {
        await openVault();
      }
    } catch {
      await openVault();
    }
    setStatusMessage(t("workspace.openedVault"));
  };

  const handleCreateNote = async (parentPathOverride?: string) => {
    const title = window.prompt(t("workspace.newNote"), "Untitled Note");
    if (!title || !title.trim()) {
      return;
    }

    try {
      const createdPath = await tauri.createNote(parentPathOverride ?? parentPathFromNotePath(selectedNotePath), title.trim());
      await refreshTree();
      selectNote(createdPath);
      setStatusMessage(t("workspace.createdNote", { name: fileNameFromPath(createdPath) }));
    } catch {
      setStatusMessage(t("workspace.createNoteFailed"));
    }
  };

  const handleCreateFolder = async (parentPathOverride?: string) => {
    const title = window.prompt(t("workspace.newFolder"), "New Folder");
    if (!title || !title.trim()) {
      return;
    }

    try {
      const createdPath = await tauri.createFolder(parentPathOverride ?? parentPathFromNotePath(selectedNotePath), title.trim());
      await refreshTree();
      selectNote(createdPath);
      setStatusMessage(t("workspace.createdFolder", { name: parentPathFromNotePath(createdPath) }));
    } catch {
      setStatusMessage(t("workspace.createFolderFailed"));
    }
  };

  const handleRenameNote = async (fromPath: string, toPath: string) => {
    try {
      const renamedPath = await tauri.renameNote(fromPath, toPath);
      setDocuments((current) =>
        current.map((document) =>
          document.notePath === fromPath
            ? {
                ...document,
                notePath: renamedPath,
                title: fileNameFromPath(renamedPath),
                updatedAt: new Date().toISOString(),
              }
            : document,
        ),
      );
      setEditorActiveDocument((current) =>
        current && current.notePath === fromPath
          ? { ...current, notePath: renamedPath, title: fileNameFromPath(renamedPath) }
          : current,
      );
      await refreshTree();
      selectNote(renamedPath);
      setStatusMessage(t("workspace.renamed", { name: fileNameFromPath(renamedPath) }));
    } catch {
      setStatusMessage(t("workspace.renameFailed"));
    }
  };

  const handleMoveNote = async (fromPath: string, toPath: string) => {
    try {
      const movedPath = await tauri.renameNote(fromPath, toPath);
      setDocuments((current) =>
        current.map((document) =>
          document.notePath === fromPath
            ? {
                ...document,
                notePath: movedPath,
                title: fileNameFromPath(movedPath),
                updatedAt: new Date().toISOString(),
              }
            : document,
        ),
      );
      setEditorActiveDocument((current) =>
        current && current.notePath === fromPath
          ? { ...current, notePath: movedPath, title: fileNameFromPath(movedPath) }
          : current,
      );
      await refreshTree();
      selectNote(movedPath);
      setStatusMessage(t("workspace.moved", { name: fileNameFromPath(movedPath) }));
    } catch {
      setStatusMessage(t("workspace.moveFailed"));
    }
  };

  const handleDeleteNote = async (notePath: string) => {
    try {
      const deleted = await tauri.deleteNote(notePath);
      if (!deleted) {
        return;
      }

      setDocuments((current) => current.filter((document) => document.notePath !== notePath));
      setEditorActiveDocument((current) => (current?.notePath === notePath ? null : current));
      await refreshTree();
      const nextPath = firstFilePath(useVaultStore.getState().tree);
      if (selectedNotePath === notePath) {
        selectNote(nextPath ?? "");
      }
      setStatusMessage(t("workspace.deleted", { name: fileNameFromPath(notePath) }));
    } catch {
      setStatusMessage(t("workspace.deleteFailed"));
    }
  };

  const handleRenameFolder = async (fromPath: string, toPath: string) => {
    try {
      const renamedFolderPath = await tauri.renameFolder(fromPath, toPath);
      setDocuments((current) =>
        current.map((document) => {
          const nextNotePath = replacePathPrefix(document.notePath, fromPath, renamedFolderPath);
          return nextNotePath === document.notePath
            ? document
            : {
                ...document,
                notePath: nextNotePath,
                title: fileNameFromPath(nextNotePath),
                updatedAt: new Date().toISOString(),
              };
        }),
      );
      setEditorActiveDocument((current) =>
        current && isWithinPath(current.notePath, fromPath)
          ? {
              ...current,
              notePath: replacePathPrefix(current.notePath, fromPath, renamedFolderPath),
              title: fileNameFromPath(replacePathPrefix(current.notePath, fromPath, renamedFolderPath)),
            }
          : current,
      );
      await refreshTree();
      if (selectedNotePath && isWithinPath(selectedNotePath, fromPath)) {
        selectNote(replacePathPrefix(selectedNotePath, fromPath, renamedFolderPath));
      }
      setStatusMessage(t("workspace.renamedFolder", { name: renamedFolderPath.split("/").at(-1) ?? renamedFolderPath }));
    } catch {
      setStatusMessage(t("workspace.renameFailed"));
    }
  };

  const handleMoveFolder = async (fromPath: string, toPath: string) => {
    try {
      const movedFolderPath = await tauri.renameFolder(fromPath, toPath);
      setDocuments((current) =>
        current.map((document) => {
          const nextNotePath = replacePathPrefix(document.notePath, fromPath, movedFolderPath);
          return nextNotePath === document.notePath
            ? document
            : {
                ...document,
                notePath: nextNotePath,
                title: fileNameFromPath(nextNotePath),
                updatedAt: new Date().toISOString(),
              };
        }),
      );
      setEditorActiveDocument((current) =>
        current && isWithinPath(current.notePath, fromPath)
          ? {
              ...current,
              notePath: replacePathPrefix(current.notePath, fromPath, movedFolderPath),
              title: fileNameFromPath(replacePathPrefix(current.notePath, fromPath, movedFolderPath)),
            }
          : current,
      );
      await refreshTree();
      if (selectedNotePath && isWithinPath(selectedNotePath, fromPath)) {
        selectNote(replacePathPrefix(selectedNotePath, fromPath, movedFolderPath));
      }
      setStatusMessage(t("workspace.moved", { name: movedFolderPath.split("/").at(-1) ?? movedFolderPath }));
    } catch {
      setStatusMessage(t("workspace.moveFailed"));
    }
  };

  const handleDeleteFolder = async (folderPath: string) => {
    try {
      const deleted = await tauri.deleteFolder(folderPath);
      if (!deleted) {
        return;
      }

      setDocuments((current) => current.filter((document) => !isWithinPath(document.notePath, folderPath)));
      setEditorActiveDocument((current) => (current && isWithinPath(current.notePath, folderPath) ? null : current));
      await refreshTree();
      const nextPath = firstFilePath(useVaultStore.getState().tree);
      if (selectedNotePath && isWithinPath(selectedNotePath, folderPath)) {
        selectNote(nextPath ?? "");
      }
      setStatusMessage(t("workspace.deletedFolder", { name: folderPath.split("/").at(-1) ?? folderPath }));
    } catch {
      setStatusMessage(t("workspace.deleteFailed"));
    }
  };

  const handleRefreshTree = async () => {
    await refreshTree();
    setStatusMessage(t("workspace.refreshed"));
  };

  const handleSaveDocument = async (document: EditorDocument) => {
    await tauri.saveNote(document.notePath, document.content);
    setStatusMessage(t("workspace.saved", { name: document.title }));
  };

  const handleCloseEditorDocument = useCallback(
    (
      closed: Pick<EditorDocument, "id" | "notePath" | "title">,
      nextActive: Pick<EditorDocument, "id" | "notePath" | "title"> | null,
    ) => {
      setDocuments((current) => current.filter((document) => document.id !== closed.id));
      setEditorActiveDocument(nextActive);
      if (selectedNotePath === closed.notePath) {
        selectNote(nextActive?.notePath ?? "");
      }
    },
    [selectNote, selectedNotePath],
  );

  const handleApplySuggestion = (edit: SuggestedEdit) => {
    setIncomingSuggestedEdit(edit);
    setIncomingSuggestedEditToken(`${edit.id}:${Date.now()}`);
    setStatusMessage(t("workspace.queuedSuggestion", { label: edit.label }));
  };

  const handleInsertImage = async () => {
    if (!shellActiveDocument?.notePath) {
      setStatusMessage(t("workspace.imageNeedNote"));
      return;
    }

    try {
      const selected = await open({
        multiple: false,
        title: t("workspace.imagePickTitle"),
        filters: [
          {
            name: "Images",
            extensions: ["png", "jpg", "jpeg", "webp", "gif", "svg"],
          },
        ],
      });

      if (typeof selected !== "string" || !selected) {
        return;
      }

      const attachment = await tauri.insertAttachment(shellActiveDocument.notePath, selected);
      const fileName = fileNameFromPath(attachment.assetRelPath);
      handleApplySuggestion({
        id: `attachment-${Date.now()}`,
        label: `${t("workspace.insertImage")} ${fileName}`,
        reason: "Embed a vault-managed attachment into the active note.",
        action: "append",
        payload: `![${fileName}](${attachment.assetRelPath})`,
      });
      setStatusMessage(t("workspace.insertedImage", { name: fileName }));
    } catch {
      setStatusMessage(t("workspace.insertImageFailed"));
    }
  };

  const handleRebuildIndex = async () => {
    try {
      await tauri.rebuildIndex(retrieval);
      setStatusMessage(t("workspace.rebuilt"));
    } catch {
      setStatusMessage(t("workspace.rebuildFallback"));
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setSearchDialogOpen(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const chromeButtons = [
    {
      id: "toggle-left-sidebar",
      label: leftSidebarHidden ? t("common.showLeftSidebar") : t("common.hideLeftSidebar"),
      icon: leftSidebarHidden ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />,
      onClick: () => setLeftSidebarHidden((current) => !current),
    },
    {
      id: "toggle-right-sidebar",
      label: rightSidebarHidden ? t("common.showRightSidebar") : t("common.hideRightSidebar"),
      icon: rightSidebarHidden ? <PanelRightOpen size={16} /> : <PanelRightClose size={16} />,
      onClick: () => setRightSidebarHidden((current) => !current),
    },
    {
      id: "command-palette",
      label: t("editor.commandPalette"),
      icon: <Command size={16} />,
      onClick: () => setCommandPaletteRequestToken((current) => current + 1),
    },
    {
      id: "open-folder",
      label: t("workspace.openFolder"),
      icon: <FolderOpen size={16} />,
      onClick: () => void handlePickVault(),
    },
    {
      id: "insert-image",
      label: t("workspace.insertImage"),
      icon: <ImagePlus size={16} />,
      onClick: () => void handleInsertImage(),
    },
    {
      id: "reindex",
      label: t("workspace.reindex"),
      icon: <Sparkles size={16} />,
      onClick: () => void handleRebuildIndex(),
    },
  ];

  const gridTemplateColumns = [
    leftSidebarHidden ? null : `${appearance.sidebarWidth}px`,
    "minmax(0, 1fr)",
    rightSidebarHidden ? null : `${appearance.aiPanelWidth}px`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <main className="app-page" style={vaultShellStyle}>
      <div className="app-window">
        <AppChrome
          mode="workspace"
          searchLabel={shellActiveDocument?.title ?? activeVault?.name ?? "Untitled.md"}
          searchTitle={t("common.search")}
          searchShortcutHint="Ctrl/Cmd+P"
          onSearchClick={() => setSearchDialogOpen(true)}
          actions={
            <>
              {chromeButtons.map((button) => (
                <button
                  key={button.id}
                  type="button"
                  className="app-chrome__icon"
                  onClick={button.onClick}
                  aria-label={button.label}
                  title={button.label}
                >
                  {button.icon}
                </button>
              ))}
            </>
          }
        />

        <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns }}>
          {!leftSidebarHidden ? (
            <aside className="flex min-h-0 flex-col border-r border-[var(--border)] bg-[var(--surface)]">
              <div className="border-b border-[var(--border)] px-3 py-2">
                <div className="flex items-center gap-2">
                  <button type="button" className="inline-flex h-9 items-center gap-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface-subtle)] px-4 text-sm font-medium text-[var(--foreground)]">
                    <Sparkles className="h-4 w-4 text-[var(--muted)]" />
                    {t("workspace.title")}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
                <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]" onClick={() => void handleCreateNote()} aria-label={t("workspace.newNote")} title={t("workspace.newNote")}>
                  <Plus className="h-4 w-4" />
                </button>
                <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]" onClick={() => void handleCreateFolder()} aria-label={t("workspace.newFolder")} title={t("workspace.newFolder")}>
                  <FolderPlus className="h-4 w-4" />
                </button>
                <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]" onClick={() => void handlePickVault()} aria-label={t("workspace.openFolder")} title={t("workspace.openFolder")}>
                  <FolderOpen className="h-4 w-4" />
                </button>
                <button type="button" className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]" onClick={() => void handleRefreshTree()} aria-label={t("workspace.refresh")} title={t("workspace.refresh")}>
                  <RefreshCw className="h-4 w-4" />
                </button>
                <button type="button" className="inline-flex h-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--muted)]" onClick={() => void handleRebuildIndex()} title={t("workspace.reindex")}>
                  {t("workspace.reindex")}
                </button>
              </div>

              <div className="border-b border-[var(--border)] px-4 py-3">
                <div className="truncate text-sm font-semibold text-[var(--foreground)]">{activeVault?.name ?? t("workspace.noVault")}</div>
                <div className="mt-1 truncate text-xs text-[var(--muted-foreground)]">{activeVault?.path ?? t("workspace.noVault")}</div>
              </div>

              <SearchPanel />

              <div className="min-h-0 flex-1 overflow-auto">
                <FileTree
                  onCreateNote={handleCreateNote}
                  onCreateFolder={handleCreateFolder}
                  onRenameNote={handleRenameNote}
                  onMoveNote={handleMoveNote}
                  onDeleteNote={handleDeleteNote}
                  onRenameFolder={handleRenameFolder}
                  onMoveFolder={handleMoveFolder}
                  onDeleteFolder={handleDeleteFolder}
                />
              </div>

              <div className="border-t border-[var(--border)] px-4 py-2 text-xs text-[var(--muted)]">{statusMessage}</div>
            </aside>
          ) : null}

          <section className="min-h-0 border-r border-[var(--border)] bg-[var(--surface)]">
            <EditorWorkspace
              documents={documents}
              initialActiveDocumentId={activeDocument?.id ?? documents[0]?.id ?? ""}
              persistenceKey={activeVault?.path ?? "default"}
              commandPaletteRequestToken={commandPaletteRequestToken}
              showOutline={showOutline}
              incomingSuggestedEdit={incomingSuggestedEdit}
              incomingSuggestedEditToken={incomingSuggestedEditToken}
              onSaveDocument={handleSaveDocument}
              onCommand={(commandId) => setStatusMessage(t("workspace.commandExecuted", { commandId }))}
              onToggleOutline={() => setShowOutline((current) => !current)}
              onActiveDocumentChange={setEditorActiveDocument}
              onCloseDocument={handleCloseEditorDocument}
            />
          </section>

          {!rightSidebarHidden ? (
            <CurrentNoteCopilotPanel
              notePath={shellActiveDocument?.notePath}
              noteTitle={shellActiveDocument?.title}
              onApplySuggestion={handleApplySuggestion}
            />
          ) : null}
        </div>

        <SearchDialog open={searchDialogOpen} onOpenChange={setSearchDialogOpen} />
      </div>
    </main>
  );
}

