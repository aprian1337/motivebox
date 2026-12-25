import React, { useState } from "react";
import { Cost } from "./billing/Cost.js";
import { LevelPicker } from "./LevelPicker.js";
import { LanguageOptions } from "./LanguageOptions.js";
import { progressOf } from "../lib/episodes.js";
import { LANGUAGES, languageName, type Language } from "../lib/languages.js";
import type { Studio } from "../lib/useStudio.js";
import { t } from "../lib/i18n.js";

/** The same episode in every language it exists in, and a way to add one. */
export const LanguageVersions: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { video, project } = studio;
  const [choice, setChoice] = useState<Language | null>(null);
  const [starting, setStarting] = useState(false);
  if (!video || !project) return null;

  const originalId = video.translated_from ?? video.id;
  const versions = studio.videos
    .filter((v) => v.id === originalId || v.translated_from === originalId)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const languageOf = (v: { language?: string | null }) => v.language ?? project.language;
  const taken = [languageOf(video), ...versions.map(languageOf)];
  const free = (Object.keys(LANGUAGES) as Language[]).filter((code) => !taken.includes(code));
  const next = choice && free.includes(choice) ? choice : free[0];

  return (
    <>
      <ul className="grid gap-2">
        {versions.map((version) => {
          const open = version.id === video.id;
          const about = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {languageName(languageOf(version))}
                  {version.id === originalId ? t(", the original") : ""}
                </span>
                <span className="block truncate text-sm font-normal opacity-75">
                  {version.title}
                </span>
              </span>
              <span className="shrink-0 text-sm font-normal opacity-75">
                {open ? t("Open now") : progressOf(version)}
              </span>
            </>
          );
          return (
            <li key={version.id}>
              {open ? (
                <div className="mb-hook" data-selected="true" aria-current="page">
                  {about}
                </div>
              ) : (
                <button
                  type="button"
                  className="mb-hook w-full text-left"
                  onClick={() => void studio.openVideo(version.id).then(() => scrollTo({ top: 0 }))}
                >
                  {about}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!video.translated_from && next ? (
        <div className="mt-5 flex flex-wrap gap-3">
          <select
            aria-label={t("Translate into")}
            className="mb-select !w-auto min-w-44"
            value={next}
            disabled={studio.readOnly || starting}
            onChange={(e) => setChoice(e.target.value as Language)}
          >
            <LanguageOptions without={taken} />
          </select>
          <button
            type="button"
            className="mb-btn mb-btn-lg"
            disabled={studio.readOnly || starting}
            onClick={() => {
              setStarting(true);
              void studio.translateEpisode(next).finally(() => setStarting(false));
            }}
          >
            {starting ? t("Starting...") : t("Translate")}
            <Cost price={studio.prices?.translate} />
          </button>
          <LevelPicker studio={studio} work="translation" disabled={starting} />
        </div>
      ) : null}
    </>
  );
};
