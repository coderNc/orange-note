import { useMemo } from "react";

interface SourceEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  fontSize?: number;
  showLineNumbers?: boolean;
  wordWrap?: boolean;
}

export function SourceEditor({
  value,
  onChange,
  placeholder,
  fontSize = 15,
  showLineNumbers = true,
  wordWrap = true,
}: SourceEditorProps) {
  const lineNumbers = useMemo(() => {
    const count = Math.max(1, value.split(/\r?\n/).length);
    return Array.from({ length: count }, (_, index) => index + 1);
  }, [value]);

  return (
    <div className={`source-editor ${showLineNumbers ? "" : "source-editor--plain"}`}>
      {showLineNumbers ? (
        <div className="source-editor__lines" style={{ fontSize: Math.max(12, fontSize - 2), lineHeight: 1.8 }}>
          {lineNumbers.map((line) => (
            <div key={line} className="source-editor__line-number">
              {line}
            </div>
          ))}
        </div>
      ) : null}
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        wrap={wordWrap ? "soft" : "off"}
        className="source-editor__textarea"
        style={{ fontSize, lineHeight: 1.8 }}
      />
    </div>
  );
}
