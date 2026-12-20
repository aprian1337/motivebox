import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/instrument-sans";
import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./styles/app.css";
import "./styles/studio.css";
import "./styles/studio-shell.css";
import "./styles/workspace-editorial.css";
import "./styles/identity-workspace.css";
import "./styles/homepage-craft.css";
import "./styles/timeline-craft.css";
import "./styles/theme-contrast.css";
import { App } from "./App.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="Motivebox encountered a rendering error.">
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
