import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { LEGAL, type LegalPage } from "./src/content/legalContent.js";
import { withLinks } from "./src/lib/withLinks.js";

const apiTarget = process.env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8080";

const LEGAL_PAGES: LegalPage[] = ["privacy", "terms"];

const escaped = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const words = (text: string) =>
  withLinks(text)
    .map((part) =>
      typeof part === "string"
        ? escaped(part)
        : `<a href="${escaped(part.href)}">${escaped(part.words)}</a>`
    )
    .join("");

/**
 * Writes privacy.html and terms.html: the same app, with the text for readers without JavaScript.
 * A server that does not know these files answers with index.html, and the app shows the page.
 */
const legalPages = (): Plugin => ({
  name: "legal-pages",
  enforce: "post",
  generateBundle(_, bundle) {
    const index = bundle["index.html"];
    if (index?.type !== "asset") this.error("there is no index.html to start from");
    for (const page of LEGAL_PAGES) {
      const { name, title, intro, updated, sections } = LEGAL[page].en;
      const text = [
        `<h1>${escaped(name)}</h1>`,
        ...[title, intro, updated].map((line) => `<p>${words(line)}</p>`),
        ...sections.flatMap((section) => [
          `<h2>${escaped(section.title)}</h2>`,
          ...section.body.map((block) =>
            typeof block === "string"
              ? `<p>${words(block)}</p>`
              : `<ul>${block.map((item) => `<li>${words(item)}</li>`).join("")}</ul>`
          ),
        ]),
      ].join("\n");
      const source = String(index.source)
        .replace(/<title>.*?<\/title>/, () => `<title>${escaped(name)} | MOTIVEBOX</title>`)
        .replace(/<noscript>.*?<\/noscript>/s, () => `<noscript>${text}</noscript>`);
      this.emitFile({ type: "asset", fileName: `${page}.html`, source });
    }
  },
});

export default defineConfig({
  plugins: [tailwindcss(), react(), legalPages()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
      "/health": { target: apiTarget, changeOrigin: true },
      "/internal": { target: apiTarget, changeOrigin: true },
    },
  },
});
