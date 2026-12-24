import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/fira-code";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@xterm/xterm/css/xterm.css";
import "./styles/index.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { App } from "./app/App";
import { bootstrap } from "./app/bootstrap";

bootstrap()
  .catch((e) => console.error("Bootstrap failed", e))
  .finally(() => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    // The window starts hidden to avoid a white flash; show it once React has painted.
    requestAnimationFrame(() => {
      getCurrentWindow()
        .show()
        .catch(() => {});
      getCurrentWindow()
        .setFocus()
        .catch(() => {});
    });
  });
