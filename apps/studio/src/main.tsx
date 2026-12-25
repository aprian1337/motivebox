import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/geist-mono";
import "@motivebox/compositions/fonts";
import "@motivebox/ui/tokens.css";
import "@motivebox/ui/controls.css";
import "@motivebox/ui/motion.css";
import "./styles/studio.css";
import "./styles/booth.css";
import { loadLanguage, t } from "./lib/i18n.js";
import { keepReferral } from "./lib/referral.js";
import { reloadWhenBuildIsStale } from "./lib/staleBuild.js";

reloadWhenBuildIsStale();
keepReferral();

async function start() {
  // English is built in, so a language that cannot be fetched stops nobody.
  await loadLanguage().catch(() => undefined);
  const [{ App }, { ErrorBoundary }] = await Promise.all([
    import("./App.js"),
    import("./components/ErrorBoundary.js"),
  ]);
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <ErrorBoundary title={t("Motivebox stopped working.")}>
        <App />
      </ErrorBoundary>
    </React.StrictMode>
  );
}

void start();
