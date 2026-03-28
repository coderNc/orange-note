import { createLowlight, common } from "lowlight";
import type { Root } from "hast";
import type { OutlineItem } from "@/shared/contracts";
import type { EditorSelection, StructuredEdit } from "@/features/editor/editor-types";

const headingPattern = /^(#{1,6})\s+(.*)$/;
const codeFenceStartPattern = /^```\s*([a-zA-Z0-9_+-]+)?\s*$/;
const lowlight = createLowlight(common);

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatInlineMarkdown(text: string) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/_(.+?)_/g, "<em>$1</em>")
    .replace(/`(.+?)`/g, "<code>$1</code>")
    .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');
}

function hastToHtml(node: Root | Root["children"][number]): string {
  if (node.type === "text") {
    return escapeHtml(node.value);
  }

  if (node.type === "element") {
    const properties = node.properties ?? {};
    const attrs = Object.entries(properties)
      .flatMap(([key, value]) => {
        if (value === null || value === undefined || value === false) {
          return [];
        }

        const attributeName = key === "className" ? "class" : key;
        const attributeValue = Array.isArray(value) ? value.join(" ") : String(value);
        return [` ${attributeName}="${escapeHtml(attributeValue)}"`];
      })
      .join("");
    const children = node.children.map(hastToHtml).join("");
    return `<${node.tagName}${attrs}>${children}</${node.tagName}>`;
  }

  if (node.type === "root") {
    return node.children.map(hastToHtml).join("");
  }

  return "";
}

function renderCodeBlock(code: string, language?: string) {
  const normalizedLanguage = language?.trim().toLowerCase();
  const highlighted = normalizedLanguage && lowlight.listLanguages().includes(normalizedLanguage)
    ? lowlight.highlight(normalizedLanguage, code)
    : lowlight.highlightAuto(code);
  const detectedLanguage = normalizedLanguage || highlighted.data?.language || "plaintext";
  const codeHtml = highlighted.children.map(hastToHtml).join("");

  return `<pre data-language="${escapeHtml(detectedLanguage)}"><code class="hljs language-${escapeHtml(detectedLanguage)}">${codeHtml}</code></pre>`;
}

function extractCodeLanguage(element: HTMLElement) {
  const preLanguage = element.getAttribute("data-language")?.trim();
  if (preLanguage) {
    return preLanguage;
  }

  const codeElement = element.querySelector("code");
  const className = codeElement?.getAttribute("class") ?? "";
  const match = className.match(/language-([^\s]+)/);
  return match?.[1] ?? "";
}

export function extractOutline(markdown: string): OutlineItem[] {
  const items: OutlineItem[] = [];

  markdown.split(/\r?\n/).forEach((line, index) => {
    const match = line.match(headingPattern);
    if (!match) {
      return;
    }

    items.push({
      id: `heading-${index + 1}`,
      text: match[2].trim(),
      level: match[1].length,
      line: index + 1,
    });
  });

  return items;
}

export function applyStructuredEdit(content: string, edit: StructuredEdit): string {
  if (edit.action === "append") {
    return `${content.replace(/\s*$/, "")}\n\n${edit.payload.trim()}\n`;
  }

  if (edit.action === "new-note") {
    return edit.payload.trim() ? `${edit.payload.trim()}\n` : content;
  }

  const selection: EditorSelection | undefined = edit.selection;
  if (!selection) {
    return content;
  }

  const before = content.slice(0, selection.start);
  const after = content.slice(selection.end);

  if (edit.action === "insert" || edit.action === "replace-selection") {
    return `${before}${edit.payload}${after}`;
  }

  return content;
}

export function markdownToHtml(markdown: string) {
  const lines = markdown.split(/\r?\n/);
  const parts: string[] = [];
  let listBuffer: string[] = [];
  let paragraphBuffer: string[] = [];
  let codeFence: string[] | null = null;
  let codeFenceLanguage = "";

  const flushParagraph = () => {
    if (!paragraphBuffer.length) {
      return;
    }
    parts.push(`<p>${formatInlineMarkdown(paragraphBuffer.join(" "))}</p>`);
    paragraphBuffer = [];
  };

  const flushList = () => {
    if (!listBuffer.length) {
      return;
    }
    parts.push(`<ul>${listBuffer.map((item) => `<li>${item}</li>`).join("")}</ul>`);
    listBuffer = [];
  };

  lines.forEach((line) => {
    const codeFenceMatch = line.match(codeFenceStartPattern);
    if (codeFenceMatch) {
      if (codeFence) {
        parts.push(renderCodeBlock(codeFence.join("\n"), codeFenceLanguage));
        codeFence = null;
        codeFenceLanguage = "";
      } else {
        flushParagraph();
        flushList();
        codeFence = [];
        codeFenceLanguage = codeFenceMatch[1] ?? "";
      }
      return;
    }

    if (codeFence) {
      codeFence.push(line);
      return;
    }

    const headingMatch = line.match(headingPattern);
    if (headingMatch) {
      flushParagraph();
      flushList();
      const level = headingMatch[1].length;
      parts.push(`<h${level}>${formatInlineMarkdown(headingMatch[2])}</h${level}>`);
      return;
    }

    const bulletMatch = line.match(/^\s*[-*+]\s+(.*)$/);
    if (bulletMatch) {
      flushParagraph();
      listBuffer.push(formatInlineMarkdown(bulletMatch[1]));
      return;
    }

    if (!line.trim()) {
      flushParagraph();
      flushList();
      return;
    }

    paragraphBuffer.push(line.trim());
  });

  flushParagraph();
  flushList();

  const remainingCodeFence = codeFence as string[] | null;
  if (remainingCodeFence !== null) {
    parts.push(renderCodeBlock(remainingCodeFence.join("\n"), codeFenceLanguage));
  }

  return parts.join("");
}

export function htmlToMarkdown(html: string) {
  if (typeof DOMParser === "undefined") {
    return html;
  }

  const document = new DOMParser().parseFromString(html, "text/html");

  const walk = (node: ChildNode): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? "";
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }

    const element = node as HTMLElement;
    const children = Array.from(element.childNodes).map(walk).join("");

    switch (element.tagName.toLowerCase()) {
      case "h1":
        return `# ${children}\n\n`;
      case "h2":
        return `## ${children}\n\n`;
      case "h3":
        return `### ${children}\n\n`;
      case "h4":
        return `#### ${children}\n\n`;
      case "h5":
        return `##### ${children}\n\n`;
      case "h6":
        return `###### ${children}\n\n`;
      case "p":
        return `${children}\n\n`;
      case "strong":
        return `**${children}**`;
      case "em":
        return `_${children}_`;
      case "code":
        return `\`${children}\``;
      case "pre": {
        const language = extractCodeLanguage(element);
        return `\`\`\`${language}\n${element.textContent ?? ""}\n\`\`\`\n\n`;
      }
      case "li":
        return `- ${children}\n`;
      case "ul":
        return `${children}\n`;
      case "ol":
        return `${children}\n`;
      case "blockquote":
        return `> ${children}\n\n`;
      case "a":
        return `[${children}](${element.getAttribute("href") ?? "#"})`;
      case "br":
        return "\n";
      default:
        return children;
    }
  };

  return Array.from(document.body.childNodes)
    .map(walk)
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
