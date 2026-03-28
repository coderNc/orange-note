import type { CSSProperties } from "react";

const workbenchVars = {
  "--background": "var(--page-bg)",
  "--background-elevated": "var(--surface)",
  "--background-editor": "var(--surface)",
  "--shadow-ambient": "var(--shadow-ambient)",
} as Record<string, string>;

export const vaultShellStyle = {
  ...workbenchVars,
  color: "var(--foreground)",
  background: "var(--page-bg)",
} as CSSProperties & Record<string, string>;
