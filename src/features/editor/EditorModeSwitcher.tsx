import { useTranslation } from "react-i18next";
import type { EditorDocument } from "@/features/editor/editor-types";

interface EditorModeSwitcherProps {
  mode: NonNullable<EditorDocument["mode"]>;
  onModeChange: (mode: NonNullable<EditorDocument["mode"]>) => void;
}

export function EditorModeSwitcher({ mode, onModeChange }: EditorModeSwitcherProps) {
  const { t } = useTranslation();
  const modes: Array<{ value: NonNullable<EditorDocument["mode"]>; label: string }> = [
    { value: "source", label: t("editor.source") },
    { value: "wysiwyg", label: t("editor.wysiwyg") },
    { value: "preview", label: t("editor.preview") },
  ];

  return (
    <div className="editor-mode-switcher">
      {modes.map((item) => {
        const active = item.value === mode;
        return (
          <button
            key={item.value}
            type="button"
            className={active ? "is-active" : ""}
            onClick={() => onModeChange(item.value)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
