import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";
import type { EditorView } from "@tiptap/pm/view";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { createLowlight, common } from "lowlight";
import "@/features/editor/editor.css";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { htmlToMarkdown, markdownToHtml } from "@/features/editor/editor-utils";

interface WysiwygEditorProps {
  value: string;
  onChange: (value: string) => void;
  fontSize?: number;
}

const codeFenceTriggerPattern = /^(?:```|~~~)\s*([a-zA-Z0-9_+-]+)?\s*$/;
const lowlight = createLowlight(common);

export function WysiwygEditor({ value, onChange, fontSize = 15 }: WysiwygEditorProps) {
  const { t } = useTranslation();
  const lastMarkdownRef = useRef(value);
  const isComposingRef = useRef(false);
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const handleFenceKeyDown = (view: EditorView, event: KeyboardEvent): boolean => {
    if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }

    const editor = editorRef.current;
    if (!editor) {
      return false;
    }

    const state = view.state;
    const selection = state.selection;
    const parent = selection.$from.parent;
    if (parent.type.name !== "paragraph") {
      return false;
    }

    const match = parent.textContent.match(codeFenceTriggerPattern);
    if (!match) {
      return false;
    }

    event.preventDefault();
    const language = match[1] ?? null;
    const chain = editor.chain();

    if (language) {
      chain.setCodeBlock({ language });
    } else {
      chain.setCodeBlock();
    }

    return chain
      .command(({ tr, state: nextState }: { tr: Transaction; state: EditorState }) => {
        const from = nextState.selection.$from.start();
        const to = nextState.selection.$from.end();
        tr.delete(from, to);
        return true;
      })
      .run();
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        codeBlock: false,
      }),
      CodeBlockLowlight.configure({
        lowlight,
      }),
      Highlight,
      Placeholder.configure({
        placeholder: t("editor.wysiwygPlaceholder"),
      }),
    ],
    content: markdownToHtml(value),
    editorProps: {
      attributes: {
        class: "wysiwyg-canvas",
      },
      handleKeyDown: handleFenceKeyDown,
    },
    onCreate({ editor: currentEditor }) {
      lastMarkdownRef.current = htmlToMarkdown(currentEditor.getHTML()) || value;
    },
    onUpdate({ editor: currentEditor }) {
      const nextMarkdown = htmlToMarkdown(currentEditor.getHTML());
      lastMarkdownRef.current = nextMarkdown;

      if (isComposingRef.current || currentEditor.view.composing) {
        return;
      }

      onChange(nextMarkdown);
    },
  });

  editorRef.current = editor;

  useEffect(() => {
    if (!editor) {
      return;
    }

    const dom = editor.view.dom;
    const handleCompositionStart = () => {
      isComposingRef.current = true;
    };
    const handleCompositionEnd = () => {
      isComposingRef.current = false;
      const nextMarkdown = htmlToMarkdown(editor.getHTML());
      lastMarkdownRef.current = nextMarkdown;
      onChange(nextMarkdown);
    };

    dom.addEventListener("compositionstart", handleCompositionStart);
    dom.addEventListener("compositionend", handleCompositionEnd);
    return () => {
      dom.removeEventListener("compositionstart", handleCompositionStart);
      dom.removeEventListener("compositionend", handleCompositionEnd);
    };
  }, [editor, onChange]);

  useEffect(() => {
    if (!editor) {
      return;
    }

    if (value === lastMarkdownRef.current) {
      return;
    }

    const nextHtml = markdownToHtml(value);
    if (editor.getHTML() !== nextHtml) {
      editor.commands.setContent(nextHtml, { emitUpdate: false });
    }
    lastMarkdownRef.current = value;
  }, [editor, value]);

  if (!editor) {
    return <div className="editor-pane__content">{t("editor.wysiwygLoading")}</div>;
  }

  return (
    <div className="wysiwyg-surface" style={{ fontSize }}>
      <EditorContent editor={editor} />
    </div>
  );
}
