import { markdownToHtml } from "@/features/editor/editor-utils";

interface PreviewPanelProps {
  value: string;
  fontSize?: number;
}

export function PreviewPanel({ value, fontSize = 15 }: PreviewPanelProps) {
  const html = markdownToHtml(value);

  return (
    <div className="editor-pane__content" style={{ fontSize }}>
      {html ? (
        <article className="markdown-preview" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p style={{ color: "var(--muted)" }}>Preview appears here while you edit the note.</p>
      )}
    </div>
  );
}
