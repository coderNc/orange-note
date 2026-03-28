import { describe, expect, it } from "vitest";
import {
  applyStructuredEdit,
  extractOutline,
  htmlToMarkdown,
  markdownToHtml,
} from "@/features/editor/editor-utils";

describe("editor-utils", () => {
  it("extracts outline items from markdown headings", () => {
    const outline = extractOutline("# Title\n\n## Section\nBody\n### Detail");

    expect(outline).toEqual([
      { id: "heading-1", text: "Title", level: 1, line: 1 },
      { id: "heading-3", text: "Section", level: 2, line: 3 },
      { id: "heading-5", text: "Detail", level: 3, line: 5 },
    ]);
  });

  it("applies append structured edits safely", () => {
    const next = applyStructuredEdit("# Note\n\nHello", {
      action: "append",
      payload: "## Copilot\n\n- Added summary",
    });

    expect(next).toContain("## Copilot");
    expect(next).toContain("- Added summary");
  });

  it("round-trips basic markdown and html", () => {
    const markdown = "# Title\n\n- one\n- two\n\n**bold**";
    const html = markdownToHtml(markdown);

    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<ul>");
    expect(htmlToMarkdown(html)).toContain("# Title");
  });

  it("round-trips fenced code blocks without injecting inline code ticks", () => {
    const markdown = "```ts\nconst value = 1;\nconsole.log(value);\n```";
    const html = markdownToHtml(markdown);
    const nextMarkdown = htmlToMarkdown(html);

    expect(html).toContain("<pre");
    expect(html).toContain('data-language="ts"');
    expect(html).toContain("hljs");
    expect(nextMarkdown).toContain("```ts");
    expect(nextMarkdown).toContain("const value = 1;");
    expect(nextMarkdown).not.toContain("`const value = 1;`");
  });
});
