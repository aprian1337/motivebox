import type { Language } from "./api.js";

export type { Language };

export const LANGUAGES: Record<Language, string> = {
  id: "Indonesian",
  en: "English",
  ms: "Malay",
  fil: "Filipino",
  es: "Spanish",
  pt: "Portuguese",
  fr: "French",
  de: "German",
  it: "Italian",
  nl: "Dutch",
  tr: "Turkish",
  pl: "Polish",
};

export const languageName = (code: string): string => LANGUAGES[code as Language] ?? code;
