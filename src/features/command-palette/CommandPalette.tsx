import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EditorCommand } from "@/features/editor/editor-types";

interface CommandPaletteProps {
  open: boolean;
  commands: EditorCommand[];
  onOpenChange: (open: boolean) => void;
  onExecute: (command: EditorCommand) => void;
}

function scoreCommand(command: EditorCommand, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return 0;
  }

  const haystack = [command.id, command.label, command.description, command.category, command.shortcut ?? ""]
    .join(" ")
    .toLowerCase();

  if (!haystack.includes(needle)) {
    return null;
  }

  const label = command.label.toLowerCase();
  const description = command.description.toLowerCase();
  const shortcut = (command.shortcut ?? "").toLowerCase();

  if (label === needle) {
    return 0;
  }
  if (label.startsWith(needle)) {
    return 1;
  }
  if (label.includes(needle)) {
    return 2;
  }
  if (description.includes(needle)) {
    return 3;
  }
  if (shortcut.includes(needle)) {
    return 4;
  }

  return 5;
}

export function CommandPalette({ open, commands, onOpenChange, onExecute }: CommandPaletteProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
      return;
    }

    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo(() => {
    const scored = commands
      .map((command) => ({ command, score: scoreCommand(command, query) }))
      .filter((entry): entry is { command: EditorCommand; score: number } => entry.score !== null)
      .sort((left, right) => left.score - right.score || left.command.label.localeCompare(right.command.label));

    return scored.map((entry) => entry.command);
  }, [commands, query]);

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(items.length - 1, 0)));
    if (query.trim()) {
      setActiveIndex(0);
    }
  }, [items.length, query]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) => Math.min(index + 1, Math.max(items.length - 1, 0)));
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) => Math.max(index - 1, 0));
      }
      if (event.key === "Enter" && items[activeIndex]) {
        event.preventDefault();
        onExecute(items[activeIndex]);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, items, onExecute, onOpenChange, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("commandPalette.ariaLabel")}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        display: "grid",
        placeItems: "center",
        background: "rgba(5, 8, 15, 0.38)",
        padding: 20,
      }}
      onMouseDown={() => onOpenChange(false)}
    >
      <div
        className="glass-panel"
        style={{
          width: "min(780px, 100%)",
          borderRadius: 28,
          overflow: "hidden",
        }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div style={{ padding: 16, borderBottom: "1px solid var(--border)" }}>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("commandPalette.searchPlaceholder")}
            aria-label={t("commandPalette.searchAriaLabel")}
            onKeyDown={(event) => {
              if (event.key === "Enter" && items[activeIndex]) {
                event.preventDefault();
                onExecute(items[activeIndex]);
              }
            }}
            style={{
              width: "100%",
              border: "none",
              outline: "none",
              background: "transparent",
              color: "var(--foreground)",
              fontSize: 16,
            }}
          />
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--muted-foreground)" }}>{t("commandPalette.help")}</div>
        </div>
        <div style={{ maxHeight: 440, overflow: "auto" }}>
          {items.length ? (
            items.map((command, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={command.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => onExecute(command)}
                  title={command.shortcut ?? command.description}
                  style={{
                    width: "100%",
                    border: "none",
                    textAlign: "left",
                    padding: "14px 16px",
                    background: active ? "linear-gradient(90deg, var(--accent-soft), rgba(255,255,255,0.05))" : "transparent",
                    color: "var(--foreground)",
                    cursor: "pointer",
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 16,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{command.label}</div>
                    <div style={{ color: "var(--muted)", fontSize: 12, marginTop: 3 }}>{command.description}</div>
                  </div>
                  <div style={{ display: "grid", gap: 6, justifyItems: "end" }}>
                    <div style={{ color: "var(--muted-foreground)", fontSize: 12 }}>{command.category}</div>
                    {command.shortcut ? (
                      <div
                        style={{
                          border: "1px solid var(--border)",
                          borderRadius: 999,
                          padding: "2px 8px",
                          color: "var(--muted-foreground)",
                          fontSize: 11,
                        }}
                      >
                        {command.shortcut}
                      </div>
                    ) : null}
                  </div>
                </button>
              );
            })
          ) : (
            <div style={{ padding: 16, color: "var(--muted)" }}>
              {t("commandPalette.emptyTitle")}
              <div style={{ marginTop: 8, fontSize: 12, color: "var(--muted-foreground)" }}>{t("commandPalette.emptyHint")}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
