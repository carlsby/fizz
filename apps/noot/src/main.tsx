// First, so the settings are under their new names before anything reads them.
import "./oldKeys";
import React from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import { t } from "./i18n";

class ErrorBoundary extends React.Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  override render() {
    return this.state.error ? (
      <main className="boot-state">
        <h1>{t("Noot could not be shown")}</h1>
        <p>{t("Your saved notes are still there. Try reloading the app.")}</p>
        <button onClick={() => location.reload()}>{t("Try again")}</button>
      </main>
    ) : (
      this.props.children
    );
  }
}

// index.html always has the root element.
createRoot(document.getElementById("root") as HTMLElement).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
