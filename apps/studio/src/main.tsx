import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/geist-mono";
import "@motivebox/compositions/fonts";
import "./styles/app.css";
import "./styles/studio.css";
import { App } from "./App.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary fallbackTitle="Motivebox encountered a rendering error.">
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
