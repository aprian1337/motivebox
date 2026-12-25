import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/geist-mono";
import "@motivebox/ui/tokens.css";
import "@motivebox/ui/controls.css";
import "@motivebox/ui/motion.css";
import "./admin.css";
import { App } from "./App.js";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
