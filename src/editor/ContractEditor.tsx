import { useEffect, useRef, useState } from "react";
import Editor, { type Monaco } from "@monaco-editor/react";
import type { editor } from "monaco-editor";

import type { Theme } from "../hooks/useTheme";
import type { EditorDiagnostic } from "../lib/compiler";
import type { ContractFile } from "../lib/contract-files";
import { defineEditorThemes, editorTheme } from "./themes";

export type CodeEditor = editor.IStandaloneCodeEditor;

interface Props {
  file: ContractFile;
  theme: Theme;
  diagnostics: readonly EditorDiagnostic[];
  /** An edit, with the id of the file whose text changed. */
  onChange: (id: string, code: string) => void;
  onReady: (codeEditor: CodeEditor | null) => void;
}

const FILES = "xian-ide://files/";
const FONT = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace';

const OPTIONS: editor.IStandaloneEditorConstructionOptions = {
  fontSize: 13,
  lineHeight: 21,
  fontFamily: FONT,
  fontLigatures: false,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  padding: { top: 14, bottom: 14 },
  glyphMargin: true,
  lineNumbersMinChars: 3,
  renderLineHighlight: "line",
  smoothScrolling: true,
  cursorBlinking: "smooth",
  stickyScroll: { enabled: false },
  bracketPairColorization: { enabled: false },
  overviewRulerLanes: 2,
  hideCursorInOverviewRuler: true,
  tabSize: 4,
  insertSpaces: true,
  wordWrap: "on",
};

/** The compiler's findings as squiggles and margin marks. */
function useDiagnosticMarks(
  mounted: { codeEditor: CodeEditor; monaco: Monaco } | null,
  fileId: string,
  diagnostics: readonly EditorDiagnostic[],
) {
  const decorations = useRef<editor.IEditorDecorationsCollection | null>(null);
  useEffect(() => {
    const model = mounted?.codeEditor.getModel();
    if (!mounted || !model) return;
    const { codeEditor, monaco } = mounted;
    monaco.editor.setModelMarkers(model, "xian-compiler", diagnostics.map((found) => ({
      severity: found.severity === "warning" ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
      message: found.message,
      code: found.code,
      startLineNumber: found.line,
      endLineNumber: found.endLine,
      startColumn: found.col,
      endColumn: Math.max(found.endCol, found.line === found.endLine ? found.col + 1 : 1),
    })));
    decorations.current ??= codeEditor.createDecorationsCollection();
    decorations.current.set(diagnostics.map((found) => ({
      range: new monaco.Range(found.line, 1, found.line, 1),
      options: {
        glyphMarginClassName: `mark mark-${found.severity}`,
        glyphMarginHoverMessage: { value: found.message },
      },
    })));
  }, [mounted, fileId, diagnostics]);
}

export function ContractEditor({ file, theme, diagnostics, onChange, onReady }: Props) {
  const [mounted, setMounted] = useState<{ codeEditor: CodeEditor; monaco: Monaco } | null>(null);
  useDiagnosticMarks(mounted, file.id, diagnostics);
  useEffect(() => () => onReady(null), [onReady]);

  return (
    <Editor
      theme={editorTheme(theme)}
      language="python"
      path={`${FILES}${file.id}`}
      value={file.code}
      loading={<span className="loading">Loading editor…</span>}
      beforeMount={defineEditorThemes}
      onMount={(codeEditor, monaco) => {
        setMounted({ codeEditor, monaco });
        onReady(codeEditor);
        void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
      }}
      // While files are switched, the editor still reports to the previous file's handler. The model knows whose text it is.
      onChange={(code) => {
        const model = mounted?.codeEditor.getModel();
        if (model && code !== undefined) onChange(model.uri.toString().slice(FILES.length), code);
      }}
      options={{ ...OPTIONS, readOnly: file.fromChain, domReadOnly: file.fromChain, ariaLabel: `Source of ${file.name}` }}
    />
  );
}
