import { FileText, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { EditorDocument } from "@/features/editor/editor-types";

interface EditorTabStripProps {
  documents: EditorDocument[];
  activeDocumentId: string;
  onSelect: (documentId: string) => void;
  onClose: (documentId: string) => void;
  onCreate?: () => void;
}

export function EditorTabStrip({
  documents,
  activeDocumentId,
  onSelect,
  onClose,
  onCreate,
}: EditorTabStripProps) {
  const { t } = useTranslation();

  return (
    <div className="editor-tab-strip">
      {documents.map((document) => {
        const active = document.id === activeDocumentId;
        return (
          <div key={document.id} className={`editor-tab ${active ? "is-active" : ""}`}>
            <button
              type="button"
              onClick={() => onSelect(document.id)}
              title={document.notePath}
              className="editor-tab__select"
            >
              <FileText size={14} className="editor-tab__icon" />
              <span className="editor-tab__title">{document.title}</span>
              {document.isDirty ? <span className="editor-tab__dot" /> : null}
            </button>
            <button
              type="button"
              aria-label={t("editor.closeTab", { title: document.title })}
              onClick={() => onClose(document.id)}
              className="editor-tab__close"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}

      <button type="button" className="editor-tab__add" onClick={onCreate} aria-label={t("editor.createTab")}>
        <Plus size={16} />
      </button>
    </div>
  );
}
