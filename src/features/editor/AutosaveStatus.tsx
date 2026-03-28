import { useTranslation } from "react-i18next";

interface AutosaveStatusProps {
  status: "idle" | "dirty" | "saving" | "saved" | "error";
  label?: string;
}

export function AutosaveStatus({ status, label }: AutosaveStatusProps) {
  const { t } = useTranslation();
  const statusLabels: Record<AutosaveStatusProps["status"], string> = {
    idle: t("editor.idle"),
    dirty: t("editor.editing"),
    saving: t("editor.saving"),
    saved: t("editor.savedLocally"),
    error: t("editor.saveFailed"),
  };

  const text = label ?? statusLabels[status];
  const stateClass = status === "saving" ? "is-saving" : status === "saved" ? "is-saved" : status === "error" ? "is-error" : "";

  return (
    <div className={`editor-autosave ${stateClass}`}>
      <span className="editor-autosave__dot" />
      <span>{text}</span>
    </div>
  );
}
