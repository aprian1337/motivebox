import React from "react";
import { Globe } from "@phosphor-icons/react";
import { chooseLanguage, language, LANGUAGES } from "../lib/i18n.js";

/** Each language in its own words, so whoever is lost in the other one finds theirs. */
export const LanguageSwitch: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div className={`flex items-center gap-1 text-sm ${className}`}>
    <Globe size={18} className="mr-1 text-ink-secondary" aria-hidden="true" />
    {LANGUAGES.map(({ id, name }) => (
      <button
        key={id}
        type="button"
        lang={id}
        aria-pressed={language() === id}
        className="min-h-11 rounded-md px-2 font-medium text-ink-secondary hover:text-ink aria-pressed:font-bold aria-pressed:text-ink"
        onClick={() => language() !== id && chooseLanguage(id)}
      >
        {name}
      </button>
    ))}
  </div>
);
