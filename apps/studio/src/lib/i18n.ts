import { createElement, Fragment, type ReactNode } from "react";

/**
 * Words on screen are written in English, where they are shown: `t("Save")`. The English text is also
 * the key of its translation in `locales/`. The language is chosen before the app loads and changes
 * with a reload, so constants outside of components can use `t` as well.
 */
export type Language = "en" | "id";

export const LANGUAGES: Array<{ id: Language; name: string }> = [
  { id: "en", name: "English" },
  { id: "id", name: "Bahasa Indonesia" },
];

const KEPT_AS = "motivebox_language";
let current: Language = "en";
let words: Record<string, string> = {};

/** The one chosen before, or else the browser's. */
function wanted(): Language {
  try {
    const kept = localStorage.getItem(KEPT_AS);
    if (kept === "en" || kept === "id") return kept;
  } catch {
    // Storage can be blocked. The browser's language still works.
  }
  return navigator.language.toLowerCase().startsWith("id") ? "id" : "en";
}

export async function loadLanguage(): Promise<void> {
  if (wanted() === "en") return;
  const [shown, other] = await Promise.all([
    import("../locales/id.json"),
    import("../locales/other.id.json"),
  ]);
  words = { ...other.default, ...shown.default };
  current = "id";
  document.documentElement.lang = "id";
}

export const language = () => current;

/** How numbers and dates are written. English leaves dates to the browser. */
export const numberLocale = () => (current === "id" ? "id-ID" : "en-US");
export const dateLocale = () => (current === "id" ? "id-ID" : undefined);

export function chooseLanguage(next: Language): void {
  try {
    localStorage.setItem(KEPT_AS, next);
  } catch {
    return;
  }
  window.location.reload();
}

/** The translation, with the spaces around the text kept. English when there is none. */
function lookUp(text: string): string {
  const key = text.trim();
  const found = words[key];
  return found === undefined ? text : text.replace(key, () => found);
}

/** What the server says, which may begin with the kind of the problem. */
export function fromServer(message: string): string {
  if (current === "en") return message;
  const [, said = ""] = /^(?:[A-Za-z' ]+: )?(.*)$/s.exec(message) ?? [];
  for (const text of [message, said]) {
    // The server writes the first letter large only when it answers.
    const found = words[text] ?? words[text.charAt(0).toLowerCase() + text.slice(1)];
    if (found) return found.charAt(0).toUpperCase() + found.slice(1);
  }
  return message;
}

const VALUE = /\{(\w+)\}/;

/** A text on screen. `{name}` stands for a value, and a translation may leave one out. */
export function t(text: string, values?: Record<string, unknown>): string {
  const found = lookUp(text);
  if (!values) return found;
  return found
    .split(VALUE)
    .map((part, i) => {
      if (i % 2 === 0) return part;
      const value = values[part];
      return value === null || value === undefined || value === false ? "" : String(value);
    })
    .join("");
}

/** The same with links, bold words or other elements as values. */
export function tx(text: string, values: Record<string, ReactNode>): ReactNode {
  return lookUp(text)
    .split(VALUE)
    .map((part, i) => createElement(Fragment, { key: i }, i % 2 === 0 ? part : values[part]));
}
