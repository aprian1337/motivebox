import React, { useEffect, useState } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import type { ProductionResponse, PublishingResponse } from "../../lib/api.js";
import { descriptionOf, openingOf } from "../../lib/description.js";
import { downloadText, fileName } from "../../lib/download.js";
import { srtText } from "../../lib/subtitles.js";
import type { Studio } from "../../lib/useStudio.js";
import { Cost } from "../billing/Cost.js";
import { LevelPicker } from "../LevelPicker.js";
import { CopyButton } from "../CopyButton.js";
import { Step } from "../Step.js";
import { t } from "../../lib/i18n.js";

const tagsOf = (text: string) =>
  text
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

/** The title, the text under the video and the search words, ready to be copied or uploaded. */
export const WordsSection: React.FC<{
  studio: Studio;
  production: ProductionResponse | null;
  publishing: PublishingResponse;
  onSave: (words: { intro: string; tags: string[] }) => Promise<void>;
}> = ({ studio, production, publishing, onSave }) => {
  const { kit } = publishing;
  const { demo, readOnly } = studio;
  const title = production?.video.title ?? kit?.title_options[0]?.text ?? "";
  const storedIntro = kit?.intro ?? "";
  const storedTags = (kit?.tags ?? []).join(", ");
  const [intro, setIntro] = useState(storedIntro);
  const [tags, setTags] = useState(storedTags);
  useEffect(() => setIntro(storedIntro), [storedIntro]);
  useEffect(() => setTags(storedTags), [storedTags]);
  const locked = demo || readOnly;

  const save = () => {
    if (!locked && (intro !== storedIntro || tags !== storedTags)) {
      void onSave({ intro, tags: tagsOf(tags) });
    }
  };
  const words = { intro, tags: tagsOf(tags), title_options: [], cover_lines: [] };
  const description = production
    ? descriptionOf(production, { ...publishing, kit: words })
    : (kit?.intro ?? "");
  const { document } = studio.history;
  const job = studio.activeJobs.find((j) => j.stage === "publish_kit");
  const written = Boolean(kit?.title_options.length);

  return (
    <Step
      id="words"
      title={t("Title and description")}
      hint={t("Written from the script, so they promise what the episode delivers.")}
      progress={job?.progressPct}
      error={studio.failureOf("publish_kit")}
      action={
        demo ? null : (
          <>
            <button
              type="button"
              className="mb-btn mb-btn-lg"
              disabled={readOnly || Boolean(job)}
              onClick={() => void studio.run("publish_kit")}
            >
              {job ? (
                t("Writing...")
              ) : (
                <>
                  {written ? t("Suggest new ones") : t("Suggest titles and words")}
                  <Cost price={studio.prices?.publish_kit} />
                </>
              )}
            </button>
            <LevelPicker studio={studio} work="publishing" disabled={Boolean(job)} />
          </>
        )
      }
    >
      {written ? (
        <fieldset className="mb-8">
          <legend className="mb-3 text-[15px] font-bold">{t("Title")}</legend>
          <div className="grid gap-2">
            {kit?.title_options.map(({ text, why }) => (
              <label key={text} className="mb-hook" data-selected={text === title}>
                <input
                  type="radio"
                  name="publish-title"
                  checked={text === title}
                  disabled={locked}
                  onChange={() => void studio.updateEpisode({ title: text })}
                />
                <span>
                  {text}
                  <span className="mt-0.5 block font-sans text-sm font-normal tracking-normal opacity-75">
                    {why}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className="mt-3 text-sm text-ink-secondary">
            {t("Your own title goes at the top of the page.")}
          </p>
        </fieldset>
      ) : null}
      <div className="mb-field">
        <label className="mb-label" htmlFor="publish-intro">
          {t("First lines under the video")}
        </label>
        <textarea
          id="publish-intro"
          className="mb-textarea"
          value={intro}
          readOnly={locked}
          maxLength={1500}
          placeholder={openingOf(production?.script_text ?? "")}
          onChange={(e) => setIntro(e.target.value)}
          onBlur={save}
        />
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="publish-tags">
          {t("Search words")}
          <span>{t("With commas")}</span>
        </label>
        <input
          id="publish-tags"
          className="mb-input"
          value={tags}
          readOnly={locked}
          onChange={(e) => setTags(e.target.value)}
          onBlur={save}
        />
      </div>
      <div className="rounded-md bg-muted p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold">{t("The whole description")}</h3>
          <CopyButton
            text={description}
            label={t("Copy the description")}
            className="mb-btn !bg-surface"
          />
        </div>
        <p
          tabIndex={0}
          role="region"
          aria-label={t("The whole description")}
          className="mt-3 max-h-64 overflow-y-auto text-[15px] leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]"
        >
          {description}
        </p>
        <p className="mt-3 text-sm text-ink-secondary">
          {t("Chapters, sources and credits follow the scenes, so they are always current.")}
        </p>
      </div>
      {document.captions.words.length > 0 ? (
        <button
          type="button"
          className="mb-text-btn mt-4 inline-flex items-center gap-2"
          onClick={() =>
            downloadText(fileName(title, ".srt"), srtText(document), "application/x-subrip")
          }
        >
          <DownloadSimple size={16} aria-hidden="true" />
          {t("Subtitles for YouTube")}
        </button>
      ) : null}
    </Step>
  );
};
