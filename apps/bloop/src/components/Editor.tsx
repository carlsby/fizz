import MonacoEditor, { DiffEditor as MonacoDiff, type OnMount } from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import { useEffect, useRef } from "react";
import "@/lib/monaco";
import { useSettings } from "@/stores/settings";
import { Spinner } from "@fizz/ui";

export type EditorMarker = { line: number; column: number; message: string };

interface EditorProps {
  value: string;
  onChange?: (v: string) => void;
  language?: string;
  readOnly?: boolean;
  markers?: EditorMarker[];
  onMount?: (editor: Monaco.editor.IStandaloneCodeEditor) => void;
  placeholder?: string;
  wordWrap?: boolean;
  lineNumbers?: boolean;
}

function useEditorOptions(): Monaco.editor.IStandaloneEditorConstructionOptions {
  const font = useSettings((s) => s.editorFont);
  const size = useSettings((s) => s.editorFontSize);
  const wrap = useSettings((s) => s.editorWordWrap);
  const minimap = useSettings((s) => s.editorMinimap);
  const ligatures = useSettings((s) => s.editorLigatures);
  return {
    fontFamily: font,
    fontSize: size,
    fontLigatures: ligatures,
    wordWrap: wrap ? "on" : "off",
    minimap: { enabled: minimap },
    automaticLayout: true,
    scrollBeyondLastLine: false,
    renderLineHighlight: "line",
    tabSize: 2,
    padding: { top: 8, bottom: 8 },
    lineNumbersMinChars: 3,
    folding: true,
    glyphMargin: false,
    smoothScrolling: true,
    overviewRulerBorder: false,
    hideCursorInOverviewRuler: true,
    scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
    stickyScroll: { enabled: false },
    contextmenu: true,
    fixedOverflowWidgets: true,
  };
}

export function Editor({
  value,
  onChange,
  language = "plaintext",
  readOnly,
  markers,
  onMount,
  placeholder,
  wordWrap,
  lineNumbers = true,
}: EditorProps) {
  const options = useEditorOptions();
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<typeof Monaco | null>(null);

  const mount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    onMount?.(editor);
  };

  useEffect(() => {
    const editor = editorRef.current,
      monaco = monacoRef.current;
    const model = editor?.getModel();
    if (!monaco || !model) return;
    monaco.editor.setModelMarkers(
      model,
      "bloop",
      (markers ?? []).map((m) => ({
        severity: monaco.MarkerSeverity.Error,
        message: m.message,
        startLineNumber: m.line,
        startColumn: m.column,
        endLineNumber: m.line,
        endColumn: m.column + 1,
      })),
    );
  }, [markers, value]);

  return (
    <div className="relative min-h-0 flex-1">
      {placeholder && !value && (
        <div className="pointer-events-none absolute left-[52px] top-[8px] z-10 font-mono text-[12.5px] text-subtle">
          {placeholder}
        </div>
      )}
      <MonacoEditor
        value={value}
        language={language}
        theme="bloop"
        onChange={(v) => onChange?.(v ?? "")}
        onMount={mount}
        loading={<Spinner />}
        options={{
          ...options,
          readOnly,
          domReadOnly: readOnly,
          lineNumbers: lineNumbers ? "on" : "off",
          ...(wordWrap !== undefined ? { wordWrap: wordWrap ? "on" : "off" } : {}),
        }}
      />
    </div>
  );
}

export function DiffEditor({
  original,
  modified,
  language = "plaintext",
  sideBySide = true,
  onChangeOriginal,
  onChangeModified,
  ignoreWhitespace,
}: {
  original: string;
  modified: string;
  language?: string;
  sideBySide?: boolean;
  onChangeOriginal?: (v: string) => void;
  onChangeModified?: (v: string) => void;
  ignoreWhitespace?: boolean;
}) {
  const options = useEditorOptions();
  const subs = useRef<Monaco.IDisposable[]>([]);
  const cbs = useRef({ onChangeOriginal, onChangeModified });
  cbs.current = { onChangeOriginal, onChangeModified };
  useEffect(() => () => subs.current.forEach((s) => s.dispose()), []);
  return (
    <div className="relative min-h-0 flex-1">
      <MonacoDiff
        original={original}
        modified={modified}
        language={language}
        theme="bloop"
        loading={<Spinner />}
        onMount={(editor) => {
          subs.current.push(
            editor
              .getOriginalEditor()
              .onDidChangeModelContent(() =>
                cbs.current.onChangeOriginal?.(editor.getOriginalEditor().getValue()),
              ),
          );
          subs.current.push(
            editor
              .getModifiedEditor()
              .onDidChangeModelContent(() =>
                cbs.current.onChangeModified?.(editor.getModifiedEditor().getValue()),
              ),
          );
        }}
        options={{
          ...options,
          renderSideBySide: sideBySide,
          originalEditable: true,
          ignoreTrimWhitespace: ignoreWhitespace ?? false,
          renderOverviewRuler: false,
          useInlineViewWhenSpaceIsLimited: false,
        }}
      />
    </div>
  );
}
