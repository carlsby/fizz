import DOMPurify from "dompurify";
import { Download, FileUp } from "lucide-react";
import { marked } from "marked";
import { useMemo } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Editor } from "@/components/Editor";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton, SplitPane } from "@/components/ui";
import { useTabState } from "@/hooks/useTabState";
import { exportTextFile, importTextFile } from "@/lib/files";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

const SAMPLE = `# Hello from Bloop

Write **Markdown** on the left and see it rendered here.

- Lists
- \`inline code\`
- [Links](https://example.com)

\`\`\`bash
wsl --list --verbose
\`\`\`

| Tool | Purpose |
| ---- | ------- |
| DNS  | Lookups |
`;

export default function MarkdownPreview({ tabId }: ToolProps) {
  const [text, setText] = useTabState(tabId, "text", SAMPLE);
  const [split, setSplit] = useTabState(tabId, "split", 0.5);
  const html = useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: false, async: false }) as string),
    [text],
  );

  return (
    <>
      <ToolHeader toolId="markdown" />
      <SplitPane
        ratio={split}
        onRatio={setSplit}
        left={
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="pane-header">
              <span className="label">{t("Markdown")}</span>
              <div className="ml-auto flex">
                <button
                  className="icon-btn"
                  title={t("Open .md file")}
                  onClick={async () => {
                    const f = await importTextFile([
                      { name: "Markdown", extensions: ["md", "markdown", "txt"] },
                    ]);
                    if (f) setText(f.text);
                  }}
                >
                  <FileUp size={14} />
                </button>
                <button
                  className="icon-btn"
                  title={t("Save .md file")}
                  onClick={() =>
                    exportTextFile(text, "document.md", [{ name: "Markdown", extensions: ["md"] }])
                  }
                >
                  <Download size={14} />
                </button>
              </div>
            </div>
            <Editor value={text} onChange={setText} language="markdown" wordWrap />
          </div>
        }
        right={
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="pane-header">
              <span className="label">{t("Preview")}</span>
              <CopyButton text={html} className="ml-auto" />
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <article
                className="md selectable mx-auto max-w-[760px] px-8 py-6"
                onClick={(e) => {
                  const a = (e.target as HTMLElement).closest("a");
                  if (a?.href) {
                    e.preventDefault();
                    openUrl(a.href).catch(() => {});
                  }
                }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
          </div>
        }
      />
    </>
  );
}
