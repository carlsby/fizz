import { Component, type ReactNode } from "react";
import { t } from "@/i18n";

/** Keeps one broken tool from taking down the whole shell. */
export class ErrorBoundary extends Component<
  { name: string; children: ReactNode },
  { error: Error | null }
> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <div className="text-[14px] font-semibold">
          {t("{name} ran into a problem", { name: this.props.name })}
        </div>
        <pre className="max-w-[640px] whitespace-pre-wrap text-[12px] text-danger">
          {this.state.error.message}
        </pre>
        <button className="btn" onClick={() => this.setState({ error: null })}>
          {t("Try again")}
        </button>
      </div>
    );
  }
}
