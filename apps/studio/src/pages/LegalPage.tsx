import React from "react";
import { Moon, Sun } from "@phosphor-icons/react";
import { Lockup, type ResolvedTheme, type ToggleTheme } from "@motivebox/ui";
import { LanguageSwitch } from "../components/LanguageSwitch.js";
import { LEGAL, withLinks, type LegalPage as Page } from "../content/legalContent.js";
import { language, t } from "../lib/i18n.js";
import "../styles/docs.css";

const Words: React.FC<{ text: string }> = ({ text }) =>
  withLinks(text).map((part, i) =>
    typeof part === "string" ? (
      part
    ) : (
      <a key={i} href={part.href}>
        {part.words}
      </a>
    )
  );

/** The privacy policy or the terms, at an address of their own that Google can check. */
export const LegalPage: React.FC<{
  page: Page;
  resolvedTheme: ResolvedTheme;
  onToggleTheme: ToggleTheme;
}> = ({ page, resolvedTheme, onToggleTheme }) => {
  const { title, name, intro, updated, sections } = LEGAL[page][language()];
  return (
    <div className="docs">
      <header className="docs-head">
        <a href="/" aria-label={"Motivebox"}>
          <Lockup product="Studio" />
        </a>
        <button
          type="button"
          className="mb-icon-btn"
          aria-label={resolvedTheme === "dark" ? t("Use light theme") : t("Use dark theme")}
          onClick={onToggleTheme}
        >
          {resolvedTheme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </header>
      <main>
        <div className="docs-intro legal-intro">
          <h1>{title}</h1>
          <div className="docs-text">
            <p className="font-semibold">{name}</p>
            <p>
              <Words text={intro} />
            </p>
            <p className="text-base text-ink-secondary">{updated}</p>
          </div>
        </div>
        {sections.map((section) => (
          <section
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-title`}
            className="docs-part legal-part"
          >
            <h2 id={`${section.id}-title`}>{section.title}</h2>
            <div className="docs-text">
              {section.body.map((block, i) =>
                typeof block === "string" ? (
                  <p key={i}>
                    <Words text={block} />
                  </p>
                ) : (
                  <ul key={i}>
                    {block.map((item) => (
                      <li key={item}>
                        <Words text={item} />
                      </li>
                    ))}
                  </ul>
                )
              )}
            </div>
          </section>
        ))}
      </main>
      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        <LanguageSwitch />
        <nav aria-label={t("Page")} className="flex gap-7 text-[15px] font-semibold">
          <a href="/" className="mb-text-btn min-h-11">
            Motivebox
          </a>
          {page === "terms" ? (
            <a href="/privacy" className="mb-text-btn min-h-11">
              {t("Privacy")}
            </a>
          ) : (
            <a href="/terms" className="mb-text-btn min-h-11">
              {t("Terms")}
            </a>
          )}
        </nav>
      </footer>
    </div>
  );
};
