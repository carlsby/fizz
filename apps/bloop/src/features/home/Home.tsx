import { ArrowRight, Search, SquareTerminal } from "lucide-react";
import { useState } from "react";
import { Logo } from "@/app/Logo";
import { terminalActions } from "@/app/TerminalPanel";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";
import { CATEGORIES, TOOLS } from "@/tools/registry";
import { t } from "@/i18n";

const isIpLike = (s: string) => /^[\d.]+$|:/.test(s);

export default function Home(_: { tabId: string }) {
  const openTool = useWorkspace((s) => s.openTool);
  const shortcuts = useSettings((s) => s.shortcuts);
  const hidden = useSettings((s) => s.hiddenTools);
  const [q, setQ] = useState("");

  const lookup = (tool: "dns" | "whois") => {
    const v = q
      .trim()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "");
    if (!v) return;
    openTool(tool, {
      state:
        tool === "dns"
          ? { name: v, type: isIpLike(v) ? "PTR" : "ALL", autorun: Date.now() }
          : { query: v, autorun: Date.now() },
    });
    setQ("");
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-12 px-10 pb-12 pt-[12vh]">
        <div className="flex flex-col items-center gap-5 text-center">
          <Logo size={56} />
          <div>
            <h1 className="text-[24px] font-semibold leading-tight">{t("bloop")}</h1>
            <p className="mt-1 text-[13px] text-muted">
              {t("DNS, network and everyday developer tools.")}
            </p>
          </div>
          <div className="flex h-[40px] w-full max-w-[520px] items-center gap-2.5 rounded-[8px] border border-line bg-panel pl-3.5 pr-1.5 focus-within:border-accent-line focus-within:shadow-[0_0_0_3px_var(--accent-soft)]">
            <Search size={15} className="shrink-0 text-subtle" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && lookup(e.shiftKey ? "whois" : "dns")}
              placeholder={t("Look up a domain or IP address")}
              spellCheck={false}
              className="mono min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:font-sans placeholder:text-subtle"
            />
            {q.trim() && (
              <>
                <button
                  className="btn btn-ghost btn-sm shrink-0"
                  title={t("Shift+Enter")}
                  onClick={() => lookup("whois")}
                >
                  {t("WHOIS")}
                </button>
                <button className="btn btn-primary btn-sm shrink-0" onClick={() => lookup("dns")}>
                  {t("DNS")} <ArrowRight size={12} />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-8 gap-y-8 lg:grid-cols-4">
          {CATEGORIES.map((cat) => {
            const tools = TOOLS.filter(
              (tool) => tool.category === cat && !tool.hidden && !hidden.includes(tool.id),
            );
            if (!tools.length) return null;
            return (
              <section key={cat} className="min-w-0">
                <div className="label mb-2 px-2">{t(cat)}</div>
                <div className="grid gap-px">
                  {tools.map((tool) => {
                    const Icon = tool.icon;
                    return (
                      <button
                        key={tool.id}
                        className="group flex h-[32px] min-w-0 items-center gap-2.5 rounded-[6px] px-2 text-left text-[13px] text-muted hover:bg-hover hover:text-text"
                        onClick={() => openTool(tool.id)}
                        title={t(tool.description)}
                      >
                        <Icon size={15} className="shrink-0 text-subtle group-hover:text-accent" />
                        <span className="truncate whitespace-nowrap">{t(tool.name)}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-line pt-5 text-[12px] text-subtle">
          <button
            className="flex items-center gap-1.5 hover:text-text"
            onClick={() => terminalActions.create()}
          >
            <SquareTerminal size={13} /> {t("New terminal")}{" "}
            <span className="kbd">{shortcuts.newTerminal}</span>
          </button>
          <button
            className="flex items-center gap-1.5 hover:text-text"
            onClick={() => window.dispatchEvent(new CustomEvent("bloop:palette"))}
          >
            {t("Search everything")} <span className="kbd">{shortcuts.palette}</span>
          </button>
          <span className="flex items-center gap-1.5">
            {t("Sidebar")} <span className="kbd">{shortcuts.toggleSidebar}</span>
          </span>
          <span className="flex items-center gap-1.5">
            {t("Close tab")} <span className="kbd">{shortcuts.closeTab}</span>{" "}
            {t("or middle click")}
          </span>
        </div>
      </div>
    </div>
  );
}
