import type { OutlineItem, SuggestedEdit } from "@/shared/contracts";

export interface EditorDocument {
  id: string;
  notePath: string;
  title: string;
  content: string;
  mode?: "source" | "wysiwyg" | "preview";
  isDirty?: boolean;
  updatedAt?: string;
}

export interface EditorSelection {
  start: number;
  end: number;
}

export interface StructuredEdit {
  action: "insert" | "replace-selection" | "append" | "new-note";
  payload: string;
  selection?: EditorSelection;
  title?: string;
}

export interface EditorCommand {
  id: string;
  label: string;
  description: string;
  category: string;
  shortcut?: string;
}

export interface EditorWorkspaceProps {
  documents?: EditorDocument[];
  initialActiveDocumentId?: string;
  persistenceKey?: string;
  commandPaletteRequestToken?: number;
  showOutline?: boolean;
  incomingSuggestedEdit?: SuggestedEdit | null;
  incomingSuggestedEditToken?: string | null;
  onSaveDocument?: (document: EditorDocument) => void | Promise<void>;
  onCommand?: (commandId: string) => void;
  onOutlineNavigate?: (item: OutlineItem) => void;
  onToggleOutline?: () => void;
  onActiveDocumentChange?: (document: Pick<EditorDocument, "id" | "notePath" | "title"> | null) => void;
  onCloseDocument?: (
    closed: Pick<EditorDocument, "id" | "notePath" | "title">,
    nextActive: Pick<EditorDocument, "id" | "notePath" | "title"> | null,
  ) => void;
}
