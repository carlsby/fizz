import { Code2, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Editor } from "@/components/Editor";
import { ToolHeader } from "@/components/ToolHeader";
import { CopyButton, EmptyState } from "@/components/ui";
import { useTabState } from "@/hooks/useTabState";
import { dbApi, errorMessage, type Snippet } from "@/lib/ipc";
import { cn, debounce, relativeTime } from "@/lib/utils";
import { toast } from "@/stores/toast";
import type { ToolProps } from "@/tools/registry";
import { t } from "@/i18n";

const LANGS = [
  "plaintext",
  "bash",
  "shell",
  "powershell",
  "bat",
  "javascript",
  "typescript",
  "json",
  "yaml",
  "sql",
  "python",
  "rust",
  "go",
  "csharp",
  "java",
  "html",
  "css",
  "markdown",
  "dockerfile",
  "ini",
  "xml",
];

export default function Snippets({ tabId }: ToolProps) {
  const [list, setList] = useState<Snippet[]>([]);
  const [selectedId, setSelectedId] = useTabState<number | null>(tabId, "selected", null);
  const [filter, setFilter] = useTabState(tabId, "filter", "");
  const [draft, setDraft] = useState<Snippet | null>(null);

  const load = () =>
    dbApi
      .snippetsList()
      .then(setList)
      .catch((e) => toast.error(errorMessage(e)));
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    setDraft(list.find((s) => s.id === selectedId) ?? null);
  }, [selectedId, list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = useMemo(
    () =>
      debounce((s: Snippet) => {
        dbApi
          .snippetsSave(s)
          .then(() =>
            setList((l) => l.map((x) => (x.id === s.id ? { ...s, updatedAt: Date.now() } : x))),
          )
          .catch((e) => toast.error(errorMessage(e)));
      }, 400),
    [],
  );

  const update = (p: Partial<Snippet>) => {
    if (!draft) return;
    const next = { ...draft, ...p };
    setDraft(next);
    if (next.title.trim()) persist(next);
  };

  const create = async () => {
    try {
      const id = await dbApi.snippetsSave({
        title: t("Untitled snippet"),
        language: "plaintext",
        content: "",
        tags: "",
      });
      await load();
      setSelectedId(id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const q = filter.toLowerCase();
  const shown = list.filter(
    (s) => !q || `${s.title} ${s.tags} ${s.language} ${s.content}`.toLowerCase().includes(q),
  );

  return (
    <>
      <ToolHeader toolId="snippets" />
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[280px] shrink-0 flex-col border-r border-line bg-sidebar">
          <div className="flex items-center gap-1.5 border-b border-line p-2">
            <div className="flex h-[28px] flex-1 items-center gap-1.5 rounded-ui border border-line bg-panel px-2">
              <Search size={12} className="text-subtle" />
              <input
                className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t("Search snippets")}
              />
            </div>
            <button
              className="btn btn-primary h-[28px] px-2"
              onClick={create}
              title={t("New snippet")}
            >
              <Plus size={14} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            {shown.map((s) => (
              <button
                key={s.id}
                className={cn(
                  "flex w-full flex-col gap-0.5 rounded-[5px] px-2.5 py-1.5 text-left hover:bg-hover",
                  s.id === selectedId && "bg-accent-soft hover:bg-accent-soft",
                )}
                onClick={() => setSelectedId(s.id!)}
              >
                <span className="w-full truncate text-[12.5px] font-medium">{s.title}</span>
                <span className="flex w-full items-center gap-1.5 text-[11px] text-subtle">
                  <span>{s.language}</span>
                  {s.tags && <span className="truncate">· {s.tags}</span>}
                  <span className="ml-auto shrink-0">{relativeTime(s.updatedAt ?? 0)}</span>
                </span>
              </button>
            ))}
            {!shown.length && (
              <div className="p-3 text-[12px] text-subtle">
                {list.length ? "No matches." : "No snippets yet."}
              </div>
            )}
          </div>
        </div>
        {!draft ? (
          <EmptyState icon={<Code2 size={20} />} title={t("Reusable snippets")}>
            {t(
              "Store commands, config fragments and code you reach for often. Snippets live in Bloop's local database and are included in settings exports.",
            )}
            <div className="mt-3">
              <button className="btn btn-primary" onClick={create}>
                <Plus size={13} /> {t("New snippet")}
              </button>
            </div>
          </EmptyState>
        ) : (
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <input
                className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold outline-none"
                value={draft.title}
                onChange={(e) => update({ title: e.target.value })}
                placeholder={t("Title")}
              />
              <select
                className="select"
                value={draft.language}
                onChange={(e) => update({ language: e.target.value })}
              >
                {LANGS.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <CopyButton text={draft.content} label={t("Copy")} />
              <button
                className="icon-btn hover:text-danger"
                title={t("Delete snippet")}
                onClick={async () => {
                  await dbApi.snippetsDelete(draft.id!);
                  setSelectedId(null);
                  load();
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
            <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
              <span className="label">{t("Tags")}</span>
              <input
                className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-subtle"
                value={draft.tags}
                onChange={(e) => update({ tags: e.target.value })}
                placeholder={t("docker, network, deploy")}
              />
            </div>
            <Editor
              value={draft.content}
              onChange={(content) => update({ content })}
              language={draft.language === "bash" ? "shell" : draft.language}
            />
          </div>
        )}
      </div>
    </>
  );
}
