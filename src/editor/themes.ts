import type { Monaco } from "@monaco-editor/react";

import type { Theme } from "../hooks/useTheme";

/** Ink and paper, with the seal colour on the decorators that expose a function on-chain. */
const PALETTES = {
  dark: {
    base: "vs-dark", background: "#0b0b0d", raised: "#1a1a1e", ink: "#e9e8e4", faint: "#4c4c55", muted: "#85858f",
    seal: "#ff6a4a", keyword: "#9fb8e8", string: "#d9b779", number: "#e8a07c", type: "#8cc7b5",
    line: "#ffffff0a", selection: "#ffffff24", border: "#ffffff1c",
  },
  light: {
    base: "vs", background: "#fbfbfa", raised: "#ffffff", ink: "#1b1b1f", faint: "#a5a5ab", muted: "#6b6b74",
    seal: "#c92d15", keyword: "#2f55a4", string: "#7d5a10", number: "#a3461c", type: "#1c6b58",
    line: "#0d0d0f08", selection: "#0d0d0f1f", border: "#0d0d0f24",
  },
} as const;

export const editorTheme = (theme: Theme) => `xian-${theme}`;

const token = (name: string, color: string, fontStyle?: string) =>
  ({ token: name, foreground: color.slice(1), fontStyle });

/** Monaco colours nested brackets by default; here they stay in the background. */
const plainBrackets = (color: string) => Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((level) => [`editorBracketHighlight.foreground${level}`, color]),
);

export function defineEditorThemes(monaco: Monaco) {
  for (const theme of ["dark", "light"] as const) {
    const palette = PALETTES[theme];
    monaco.editor.defineTheme(editorTheme(theme), {
      base: palette.base,
      inherit: true,
      rules: [
        token("", palette.ink),
        token("comment", palette.muted, "italic"),
        token("keyword", palette.keyword),
        token("string", palette.string),
        token("number", palette.number),
        token("type", palette.type),
        token("tag", palette.seal, "bold"),
        token("delimiter", palette.muted),
      ],
      colors: {
        "editor.background": palette.background,
        "editor.foreground": palette.ink,
        "editor.lineHighlightBackground": palette.line,
        "editor.lineHighlightBorder": "#00000000",
        "editor.selectionBackground": palette.selection,
        "editor.inactiveSelectionBackground": palette.line,
        "editorCursor.foreground": palette.seal,
        "editorLineNumber.foreground": palette.faint,
        "editorLineNumber.activeForeground": palette.ink,
        "editorIndentGuide.background1": palette.line,
        "editorIndentGuide.activeBackground1": palette.border,
        "editorWidget.background": palette.raised,
        "editorWidget.border": palette.border,
        "editorHoverWidget.background": palette.raised,
        "editorHoverWidget.border": palette.border,
        "editorSuggestWidget.background": palette.raised,
        "editorSuggestWidget.border": palette.border,
        "editorOverviewRuler.border": "#00000000",
        "focusBorder": palette.border,
        ...plainBrackets(palette.muted),
      },
    });
  }
}
