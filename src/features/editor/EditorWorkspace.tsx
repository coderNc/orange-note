import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListTree } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AutosaveStatus } from "@/features/editor/AutosaveStatus";
import { CommandPalette } from "@/features/command-palette/CommandPalette";
import { EditorModeSwitcher } from "@/features/editor/EditorModeSwitcher";
import { EditorTabStrip } from "@/features/editor/EditorTabStrip";
import { PreviewPanel } from "@/features/editor/PreviewPanel";
import { SourceEditor } from "@/features/editor/SourceEditor";
import { WysiwygEditor } from "@/features/editor/WysiwygEditor";
import { applyStructuredEdit, extractOutline } from "@/features/editor/editor-utils";
import type { EditorCommand, EditorDocument, EditorWorkspaceProps } from "@/features/editor/editor-types";
import { useSettingsStore } from "@/features/settings/settings-store";
import { OutlinePanel } from "@/features/outline/OutlinePanel";
import { mockTabs } from "@/shared/mock-data";
import "@/features/editor/editor.css";

const nowIso = () => new Date().toISOString();
const EDITOR_WORKSPACE_STORAGE_PREFIX = "orange-note.editor-workspace";

interface PersistedEditorWorkspaceState {
  activeDocumentId: string;
  tabs: EditorDocument[];
}

function splitFileName(notePath: string) {
  const parts = notePath.split(/[\\/]/);
  const file = parts.pop() ?? notePath;
  const match = file.match(/^(.*?)(\.[^.]+)?$/);
  return {
    prefix: parts.length ? `${parts.join("/")}/` : "",
    stem: match?.[1] ?? file,
    extension: match?.[2] ?? ".md",
  };
}

function editorWorkspaceStorageKey(persistenceKey: string) {
  return `${EDITOR_WORKSPACE_STORAGE_PREFIX}:${encodeURIComponent(persistenceKey)}`;
}

function loadPersistedWorkspace(persistenceKey?: string): PersistedEditorWorkspaceState | null {
  if (!persistenceKey || typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(editorWorkspaceStorageKey(persistenceKey));
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw) as Partial<PersistedEditorWorkspaceState>;
    const tabs = Array.isArray(parsed.tabs)
      ? parsed.tabs.filter(
          (tab): tab is EditorDocument => Boolean(tab?.id && typeof tab?.notePath === "string" && typeof tab?.title === "string" && typeof tab?.content === "string"),
        )
      : [];

    if (!tabs.length) {
      return null;
    }

    return {
      activeDocumentId: typeof parsed.activeDocumentId === "string" ? parsed.activeDocumentId : tabs[0].id,
      tabs,
    };
  } catch {
    return null;
  }
}

function persistWorkspace(persistenceKey: string, state: PersistedEditorWorkspaceState | null) {
  if (typeof window === "undefined") {
    return;
  }

  const storageKey = editorWorkspaceStorageKey(persistenceKey);
  if (!state || !state.tabs.length) {
    window.localStorage.removeItem(storageKey);
    return;
  }

  window.localStorage.setItem(storageKey, JSON.stringify(state));
}

function mergeDocuments(baseTabs: EditorDocument[], incomingDocuments: EditorDocument[]) {
  const merged = [...baseTabs];

  for (const incoming of incomingDocuments) {
    const index = merged.findIndex(
      (document) => document.id === incoming.id || document.notePath === incoming.notePath,
    );

    if (index >= 0) {
      merged[index] = { ...incoming, ...merged[index] };
    } else {
      merged.push(incoming);
    }
  }

  return merged;
}

function makeScratchDocument(index = 1, seed?: Partial<EditorDocument>, defaultMode: NonNullable<EditorDocument["mode"]> = "source"): EditorDocument {
  return {
    id: `scratch-${Date.now()}-${index}`,
    notePath: seed?.notePath ?? `Untitled-${index}.md`,
    title: seed?.title ?? `Untitled ${index}`,
    content: seed?.content ?? "# Untitled\n\n",
    mode: seed?.mode ?? defaultMode,
    isDirty: seed?.isDirty ?? true,
    updatedAt: nowIso(),
  };
}

function duplicateDocument(document: EditorDocument, index: number): EditorDocument {
  const { prefix, stem, extension } = splitFileName(document.notePath);
  return {
    ...document,
    id: `duplicate-${Date.now()}-${index}`,
    notePath: `${prefix}${stem} copy${extension}`,
    title: `Copy of ${document.title}`,
    isDirty: true,
    updatedAt: nowIso(),
  };
}

const defaultDocuments: EditorDocument[] = mockTabs.map((document) => ({
  id: document.id,
  notePath: document.notePath,
  title: document.title,
  content: document.content,
  mode: document.mode,
  isDirty: document.isDirty,
  updatedAt: document.updatedAt,
}));

export function EditorWorkspace({
  documents = defaultDocuments,
  initialActiveDocumentId = documents[0]?.id ?? "",
  persistenceKey,
  commandPaletteRequestToken = 0,
  showOutline = true,
  incomingSuggestedEdit,
  incomingSuggestedEditToken,
  onSaveDocument,
  onCommand,
  onOutlineNavigate,
  onToggleOutline,
  onActiveDocumentChange,
  onCloseDocument,
}: EditorWorkspaceProps) {
  const { t } = useTranslation();
  const editorSettings = useSettingsStore((state) => state.editor);
  const hydratedPersistenceKeyRef = useRef<string | null>(null);
  const [tabs, setTabs] = useState<EditorDocument[]>(documents);
  const [activeDocumentId, setActiveDocumentId] = useState(initialActiveDocumentId);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");

  const commands = useMemo<EditorCommand[]>(
    () => [
      {
        id: "save-document",
        label: t("editor.commands.saveDocument.label"),
        description: t("editor.commands.saveDocument.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Ctrl/Cmd+S",
      },
      {
        id: "save-all-documents",
        label: t("editor.commands.saveAllDocuments.label"),
        description: t("editor.commands.saveAllDocuments.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Ctrl/Cmd+Shift+S",
      },
      {
        id: "new-scratch-note",
        label: t("editor.commands.newScratchNote.label"),
        description: t("editor.commands.newScratchNote.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Ctrl/Cmd+N",
      },
      {
        id: "duplicate-active-tab",
        label: t("editor.commands.duplicateActiveTab.label"),
        description: t("editor.commands.duplicateActiveTab.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Ctrl/Cmd+D",
      },
      {
        id: "close-active-tab",
        label: t("editor.commands.closeActiveTab.label"),
        description: t("editor.commands.closeActiveTab.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Ctrl/Cmd+W",
      },
      {
        id: "close-other-tabs",
        label: t("editor.commands.closeOtherTabs.label"),
        description: t("editor.commands.closeOtherTabs.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Ctrl/Cmd+Alt+W",
      },
      {
        id: "previous-tab",
        label: t("editor.commands.previousTab.label"),
        description: t("editor.commands.previousTab.description"),
        category: t("commandPalette.categories.navigation"),
        shortcut: "Ctrl/Cmd+Shift+Tab",
      },
      {
        id: "next-tab",
        label: t("editor.commands.nextTab.label"),
        description: t("editor.commands.nextTab.description"),
        category: t("commandPalette.categories.navigation"),
        shortcut: "Ctrl/Cmd+Tab",
      },
      {
        id: "switch-source",
        label: t("editor.commands.switchSource.label"),
        description: t("editor.commands.switchSource.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Alt+1",
      },
      {
        id: "switch-wysiwyg",
        label: t("editor.commands.switchWysiwyg.label"),
        description: t("editor.commands.switchWysiwyg.description"),
        category: t("commandPalette.categories.editing"),
        shortcut: "Alt+2",
      },
      {
        id: "switch-preview",
        label: t("editor.commands.switchPreview.label"),
        description: t("editor.commands.switchPreview.description"),
        category: t("commandPalette.categories.viewing"),
        shortcut: "Alt+3",
      },
      {
        id: "jump-first-heading",
        label: t("editor.commands.jumpFirstHeading.label"),
        description: t("editor.commands.jumpFirstHeading.description"),
        category: t("commandPalette.categories.navigation"),
      },
      {
        id: "apply-append",
        label: t("editor.commands.applyAppend.label"),
        description: t("editor.commands.applyAppend.description"),
        category: t("commandPalette.categories.ai"),
      },
      {
        id: "open-command-palette",
        label: t("editor.commands.openCommandPalette.label"),
        description: t("editor.commands.openCommandPalette.description"),
        category: t("commandPalette.categories.navigation"),
        shortcut: "Ctrl/Cmd+K",
      },
    ],
    [t],
  );

  useEffect(() => {
    if (hydratedPersistenceKeyRef.current !== persistenceKey) {
      hydratedPersistenceKeyRef.current = persistenceKey ?? null;
      const persisted = loadPersistedWorkspace(persistenceKey);
      const nextTabs = persisted ? mergeDocuments(persisted.tabs, documents) : documents;
      const fallbackActiveDocumentId = initialActiveDocumentId || nextTabs[0]?.id || "";
      const nextActiveDocumentId =
        persisted?.activeDocumentId && nextTabs.some((document) => document.id === persisted.activeDocumentId)
          ? persisted.activeDocumentId
          : fallbackActiveDocumentId;

      setTabs(nextTabs);
      setActiveDocumentId(nextActiveDocumentId);
      return;
    }

    setTabs((current) => {
      const nextTabs = mergeDocuments(current, documents);
      setActiveDocumentId((active) =>
        active && nextTabs.some((document) => document.id === active)
          ? active
          : initialActiveDocumentId || nextTabs[0]?.id || "",
      );
      return nextTabs;
    });
  }, [documents, initialActiveDocumentId, persistenceKey]);

  useEffect(() => {
    if (!commandPaletteRequestToken) {
      return;
    }

    setCommandPaletteOpen(true);
  }, [commandPaletteRequestToken]);

  const activeDocument = tabs.find((document) => document.id === activeDocumentId) ?? tabs[0];
  const activeDocumentIndex = useMemo(() => tabs.findIndex((document) => document.id === activeDocumentId), [activeDocumentId, tabs]);
  const mode = activeDocument?.mode ?? editorSettings.defaultMode;
  const outline = useMemo(() => extractOutline(activeDocument?.content ?? ""), [activeDocument?.content]);
  const dirtyTabs = tabs.filter((document) => document.isDirty).length;
  const wordCount = useMemo(() => {
    const content = activeDocument?.content ?? "";
    return content.trim() ? content.trim().split(/\s+/).length : 0;
  }, [activeDocument?.content]);

  useEffect(() => {
    onActiveDocumentChange?.(
      activeDocument
        ? {
            id: activeDocument.id,
            notePath: activeDocument.notePath,
            title: activeDocument.title,
          }
        : null,
    );
  }, [activeDocument, onActiveDocumentChange]);

  useEffect(() => {
    if (!persistenceKey) {
      return;
    }

    persistWorkspace(
      persistenceKey,
      tabs.length
        ? {
            activeDocumentId: activeDocumentId || tabs[0]?.id || "",
            tabs,
          }
        : null,
    );
  }, [activeDocumentId, persistenceKey, tabs]);

  const patchActiveDocument = useCallback(
    (content: string) => {
      setTabs((current) =>
        current.map((document) =>
          document.id === activeDocumentId
            ? {
                ...document,
                content,
                isDirty: true,
                updatedAt: nowIso(),
              }
            : document,
        ),
      );
    },
    [activeDocumentId],
  );

  useEffect(() => {
    if (!incomingSuggestedEdit || !incomingSuggestedEditToken || !activeDocument) {
      return;
    }

    const nextContent = applyStructuredEdit(activeDocument.content, {
      action: incomingSuggestedEdit.action,
      payload: incomingSuggestedEdit.payload,
    });
    patchActiveDocument(nextContent);
  }, [activeDocument, incomingSuggestedEdit, incomingSuggestedEditToken, patchActiveDocument]);

  const saveDocuments = useCallback(
    async (documentsToSave: EditorDocument[]) => {
      if (!documentsToSave.length) {
        return;
      }

      setAutosaveStatus("saving");
      try {
        for (const document of documentsToSave) {
          await onSaveDocument?.(document);
        }
        const ids = new Set(documentsToSave.map((document) => document.id));
        setTabs((current) =>
          current.map((document) => (ids.has(document.id) ? { ...document, isDirty: false, updatedAt: nowIso() } : document)),
        );
        setAutosaveStatus("saved");
      } catch {
        setAutosaveStatus("error");
      }
    },
    [onSaveDocument],
  );

  const saveActiveDocument = useCallback(async () => {
    const current = tabs.find((document) => document.id === activeDocumentId);
    if (!current) {
      return;
    }

    await saveDocuments([current]);
  }, [activeDocumentId, saveDocuments, tabs]);

  const saveAllDocuments = useCallback(async () => {
    await saveDocuments(tabs.filter((document) => document.isDirty));
  }, [saveDocuments, tabs]);

  const updateActiveDocumentMode = useCallback(
    (nextMode: NonNullable<EditorDocument["mode"]>) => {
      setTabs((current) => current.map((document) => (document.id === activeDocumentId ? { ...document, mode: nextMode } : document)));
    },
    [activeDocumentId],
  );

  const createScratchTab = useCallback(() => {
    const scratch = makeScratchDocument(tabs.length + 1, undefined, editorSettings.defaultMode);
    setTabs((current) => [...current, scratch]);
    setActiveDocumentId(scratch.id);
  }, [editorSettings.defaultMode, tabs.length]);

  const duplicateActiveTab = useCallback(() => {
    if (!activeDocument) {
      return;
    }

    const copy = duplicateDocument(activeDocument, tabs.length + 1);
    setTabs((current) => [...current, copy]);
    setActiveDocumentId(copy.id);
  }, [activeDocument, tabs.length]);

  const closeDocument = useCallback(
    (documentId: string) => {
      const index = tabs.findIndex((document) => document.id === documentId);
      if (index < 0) {
        return;
      }

      const closed = tabs[index];
      const remaining = tabs.filter((document) => document.id !== documentId);
      const nextActive = remaining[Math.min(index, Math.max(remaining.length - 1, 0))] ?? null;

      setTabs(remaining);
      if (documentId === activeDocumentId) {
        setActiveDocumentId(nextActive?.id ?? "");
      }

      onCloseDocument?.(
        {
          id: closed.id,
          notePath: closed.notePath,
          title: closed.title,
        },
        nextActive
          ? {
              id: nextActive.id,
              notePath: nextActive.notePath,
              title: nextActive.title,
            }
          : null,
      );
    },
    [activeDocumentId, onCloseDocument, tabs],
  );

  const closeOtherTabs = useCallback(() => {
    if (!activeDocument) {
      return;
    }

    setTabs((current) => current.filter((document) => document.id === activeDocument.id));
  }, [activeDocument]);

  const activateAdjacentDocument = useCallback(
    (direction: 1 | -1) => {
      if (!tabs.length) {
        return;
      }

      const nextIndex = activeDocumentIndex < 0 ? 0 : (activeDocumentIndex + direction + tabs.length) % tabs.length;
      const next = tabs[nextIndex];
      if (next) {
        setActiveDocumentId(next.id);
      }
    },
    [activeDocumentIndex, tabs],
  );

  const goToFirstHeading = useCallback(() => {
    if (outline[0]) {
      onOutlineNavigate?.(outline[0]);
    }
  }, [onOutlineNavigate, outline]);

  const executeStructuredEdit = useCallback(() => {
    if (!activeDocument) {
      return;
    }

    const nextContent = applyStructuredEdit(activeDocument.content, {
      action: "append",
      payload: "\n## Copilot Suggestion\n- Review the retrieval latency budget.",
    });
    patchActiveDocument(nextContent);
  }, [activeDocument, patchActiveDocument]);

  const executeCommand = useCallback(
    (command: EditorCommand) => {
      onCommand?.(command.id);

      switch (command.id) {
        case "save-document":
          setCommandPaletteOpen(false);
          void saveActiveDocument();
          return;
        case "save-all-documents":
          setCommandPaletteOpen(false);
          void saveAllDocuments();
          return;
        case "new-scratch-note":
          setCommandPaletteOpen(false);
          createScratchTab();
          return;
        case "duplicate-active-tab":
          setCommandPaletteOpen(false);
          duplicateActiveTab();
          return;
        case "close-active-tab":
          setCommandPaletteOpen(false);
          if (activeDocument) {
            closeDocument(activeDocument.id);
          }
          return;
        case "close-other-tabs":
          setCommandPaletteOpen(false);
          closeOtherTabs();
          return;
        case "previous-tab":
          setCommandPaletteOpen(false);
          activateAdjacentDocument(-1);
          return;
        case "next-tab":
          setCommandPaletteOpen(false);
          activateAdjacentDocument(1);
          return;
        case "switch-source":
          setCommandPaletteOpen(false);
          updateActiveDocumentMode("source");
          return;
        case "switch-wysiwyg":
          setCommandPaletteOpen(false);
          updateActiveDocumentMode("wysiwyg");
          return;
        case "switch-preview":
          setCommandPaletteOpen(false);
          updateActiveDocumentMode("preview");
          return;
        case "jump-first-heading":
          setCommandPaletteOpen(false);
          goToFirstHeading();
          return;
        case "apply-append":
          setCommandPaletteOpen(false);
          executeStructuredEdit();
          return;
        case "open-command-palette":
          setCommandPaletteOpen(true);
          return;
        default:
          setCommandPaletteOpen(false);
      }
    },
    [
      activateAdjacentDocument,
      activeDocument,
      closeDocument,
      closeOtherTabs,
      createScratchTab,
      duplicateActiveTab,
      executeStructuredEdit,
      goToFirstHeading,
      onCommand,
      saveActiveDocument,
      saveAllDocuments,
      updateActiveDocumentMode,
    ],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isShortcut = event.metaKey || event.ctrlKey;
      if (isShortcut && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandPaletteOpen(true);
      }
      if (isShortcut && event.key.toLowerCase() === "s" && event.shiftKey) {
        event.preventDefault();
        void saveAllDocuments();
      } else if (isShortcut && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void saveActiveDocument();
      }
      if (isShortcut && event.key.toLowerCase() === "n") {
        event.preventDefault();
        createScratchTab();
      }
      if (isShortcut && event.key.toLowerCase() === "d") {
        event.preventDefault();
        duplicateActiveTab();
      }
      if (isShortcut && event.key.toLowerCase() === "w" && event.shiftKey) {
        event.preventDefault();
        closeOtherTabs();
      } else if (isShortcut && event.key.toLowerCase() === "w") {
        event.preventDefault();
        if (activeDocument) {
          closeDocument(activeDocument.id);
        }
      }
      if (isShortcut && event.key === "Tab" && event.shiftKey) {
        event.preventDefault();
        activateAdjacentDocument(-1);
      } else if (isShortcut && event.key === "Tab") {
        event.preventDefault();
        activateAdjacentDocument(1);
      }
      if (event.altKey && event.key === "1") {
        event.preventDefault();
        updateActiveDocumentMode("source");
      }
      if (event.altKey && event.key === "2") {
        event.preventDefault();
        updateActiveDocumentMode("wysiwyg");
      }
      if (event.altKey && event.key === "3") {
        event.preventDefault();
        updateActiveDocumentMode("preview");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeDocument,
    activateAdjacentDocument,
    closeDocument,
    closeOtherTabs,
    createScratchTab,
    duplicateActiveTab,
    saveActiveDocument,
    saveAllDocuments,
    updateActiveDocumentMode,
  ]);

  useEffect(() => {
    const dirty = tabs.some((document) => document.isDirty);
    if (!dirty) {
      setAutosaveStatus("saved");
      const timer = window.setTimeout(() => setAutosaveStatus("idle"), 1200);
      return () => window.clearTimeout(timer);
    }

    setAutosaveStatus("dirty");
    const timer = window.setTimeout(() => {
      void saveAllDocuments();
    }, editorSettings.autosaveDelayMs);
    return () => window.clearTimeout(timer);
  }, [editorSettings.autosaveDelayMs, saveAllDocuments, tabs]);

  if (!activeDocument) {
    return <div className="editor-shell">{t("editor.noOpenDocuments")}</div>;
  }

  const outlineToggleLabel = showOutline ? t("editor.hideOutline") : t("editor.showOutline");
  const stageStyle = showOutline
    ? undefined
    : { gridTemplateColumns: mode === "preview" ? "minmax(0, 1fr) minmax(0, 1fr)" : "minmax(0, 1fr)" };

  return (
    <div className="editor-shell">
      <div className="editor-shell__topbar">
        <EditorTabStrip
          documents={tabs}
          activeDocumentId={activeDocument.id}
          onSelect={setActiveDocumentId}
          onClose={closeDocument}
          onCreate={createScratchTab}
        />
      </div>

      <div className={`editor-stage ${mode === "preview" ? "is-split" : ""}`} style={stageStyle}>
        {mode === "source" ? (
          <div className="editor-pane">
            <SourceEditor
              value={activeDocument.content}
              onChange={patchActiveDocument}
              placeholder={t("editor.sourcePlaceholder")}
              fontSize={editorSettings.fontSize}
              showLineNumbers={editorSettings.showLineNumbers}
              wordWrap={editorSettings.wordWrap}
            />
          </div>
        ) : null}

        {mode === "wysiwyg" ? (
          <div className="editor-pane">
            <WysiwygEditor value={activeDocument.content} onChange={patchActiveDocument} fontSize={editorSettings.fontSize} />
          </div>
        ) : null}

        {mode === "preview" ? (
          <>
            <div className="editor-pane">
              <SourceEditor
                value={activeDocument.content}
                onChange={patchActiveDocument}
                placeholder={t("editor.sourcePlaceholder")}
                fontSize={editorSettings.fontSize}
                showLineNumbers={editorSettings.showLineNumbers}
                wordWrap={editorSettings.wordWrap}
              />
            </div>
            <div className="editor-pane editor-pane--preview">
              <PreviewPanel value={activeDocument.content} fontSize={editorSettings.fontSize} />
            </div>
          </>
        ) : null}

        {showOutline ? <OutlinePanel items={outline} activeLine={outline[0]?.line} onSelect={(item) => onOutlineNavigate?.(item)} /> : null}
      </div>

      <div className="editor-statusbar">
        <div className="editor-statusbar__group">
          <EditorModeSwitcher mode={mode} onModeChange={updateActiveDocumentMode} />
          <button
            type="button"
            className="editor-command-button inline-flex h-8 w-8 items-center justify-center p-0"
            aria-label={outlineToggleLabel}
            title={outlineToggleLabel}
            onClick={onToggleOutline}
          >
            <ListTree size={16} />
          </button>
          <AutosaveStatus status={autosaveStatus} />
        </div>
        <div className="editor-statusbar__group">
          <span>{activeDocument.notePath}</span>
          <span>{t("editor.unsavedTabs", { count: dirtyTabs })}</span>
          <span>{t("editor.words", { count: wordCount })}</span>
          <span>{t("editor.openTabs", { count: tabs.length })}</span>
        </div>
      </div>

      <CommandPalette open={commandPaletteOpen} commands={commands} onOpenChange={setCommandPaletteOpen} onExecute={executeCommand} />
    </div>
  );
}
