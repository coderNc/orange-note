import { useTranslation } from "react-i18next";
import type { OutlineItem } from "@/shared/contracts";

interface OutlinePanelProps {
  items: OutlineItem[];
  activeLine?: number;
  onSelect?: (item: OutlineItem) => void;
}

export function OutlinePanel({ items, activeLine, onSelect }: OutlinePanelProps) {
  const { t } = useTranslation();

  return (
    <aside className="outline-panel">
      <div className="outline-panel__header">
        <div>
          <h3 className="outline-panel__title">{t("outline.title")}</h3>
          <div className="outline-panel__subtitle">{t("outline.subtitle")}</div>
        </div>
        <span className="outline-panel__count">{t("outline.items", { count: items.length })}</span>
      </div>

      <div className="outline-panel__list">
        {items.length ? (
          items.map((item) => {
            const active = activeLine === item.line;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect?.(item)}
                className={`outline-panel__item ${active ? "is-active" : ""}`}
                style={{ marginLeft: (item.level - 1) * 8 }}
              >
                <div>{item.text}</div>
                <div className="outline-panel__line">{t("outline.line", { line: item.line })}</div>
              </button>
            );
          })
        ) : (
          <div className="outline-panel__empty">{t("outline.empty")}</div>
        )}
      </div>
    </aside>
  );
}
