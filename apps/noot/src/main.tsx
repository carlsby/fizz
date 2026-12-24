import React from "react";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

class ErrorBoundary extends React.Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  override render() {
    return this.state.error ? (
      <main className="boot-state">
        <h1>Noot kunde inte visas</h1>
        <p>Dina sparade anteckningar finns kvar. Försök att ladda om appen.</p>
        <button onClick={() => location.reload()}>Försök igen</button>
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
