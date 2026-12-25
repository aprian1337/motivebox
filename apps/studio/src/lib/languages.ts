import type { Language } from "./api.js";
import { t } from "./i18n.js";

export type { Language };

export const LANGUAGES: Record<Language, string> = {
  id: t("Indonesian"),
  en: t("English"),
  ms: t("Malay"),
  fil: t("Filipino"),
  es: t("Spanish"),
  pt: t("Portuguese"),
  fr: t("French"),
  de: t("German"),
  it: t("Italian"),
  nl: t("Dutch"),
  tr: t("Turkish"),
  pl: t("Polish"),
};

export const languageName = (code: string): string => LANGUAGES[code as Language] ?? code;
