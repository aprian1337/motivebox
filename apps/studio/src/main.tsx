import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/geist-mono";
import "@motivebox/compositions/fonts";
import "./styles/app.css";
import "./styles/studio.css";
import { App } from "./App.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { reloadWhenBuildIsStale } from "./lib/staleBuild.js";

reloadWhenBuildIsStale();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary title="Motivebox stopped working.">
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
