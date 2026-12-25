import React from "react";
import { CheckSection } from "../components/publish/CheckSection.js";
import { OriginsSection } from "../components/publish/OriginsSection.js";
import { ShortsSection } from "../components/publish/ShortsSection.js";
import { ThumbnailSection } from "../components/publish/ThumbnailSection.js";
import { WordsSection } from "../components/publish/WordsSection.js";
import { StepPage, type StepLink } from "../components/Step.js";
import { usePublishing } from "../lib/usePublishing.js";
import type { Studio } from "../lib/useStudio.js";
import type { EditorStart } from "./EditorWorkspace.js";
import { t, tx } from "../lib/i18n.js";

/** The last page of an episode: what to look at, its words, its picture, its Shorts, its proof. */
export const PublishWorkspace: React.FC<{
  studio: Studio;
  onOpenScene: (sceneId: string, panel: EditorStart["panel"]) => void;
  onOpenWriting: (part: string) => void;
}> = ({ studio, onOpenScene, onOpenWriting }) => {
  const { publishing, error, reload, judge, saveWords, makeShort } = usePublishing(studio);
  if (!publishing) {
    return (
      <div className="grid flex-1 place-content-center gap-4 px-5 text-center">
        <p role={error ? "alert" : "status"} className="text-ink-secondary">
          {error ?? t("Checking the episode...")}
        </p>
        {error ? (
          <button
            type="button"
            className="mb-btn justify-self-center"
            onClick={() => void reload()}
          >
            {t("Try again")}
          </button>
        ) : null}
      </div>
    );
  }

  const { readiness, short_of: full } = publishing;
  const production = studio.production;
  const steps: StepLink[] = [
    { id: "check", label: t("Check"), done: readiness.findings.every((f) => f.accepted) },
    { id: "words", label: t("Title and words"), done: Boolean(publishing.kit?.intro) },
    { id: "thumbnail", label: t("Thumbnail"), done: Boolean(publishing.thumbnail) },
    ...(publishing.can_make_shorts
      ? [{ id: "shorts", label: t("Shorts"), done: publishing.shorts.length > 0 }]
      : []),
    {
      id: "origins",
      label: t("Origins"),
      done: publishing.origins.every((o) => o.origin !== "unknown"),
    },
  ];

  return (
    <StepPage steps={steps}>
      {error ? (
        <p role="alert" className="mt-8 text-[15px] text-err">
          {error}
        </p>
      ) : null}
      {full ? (
        <p className="mt-8 flex flex-wrap items-center gap-x-4 rounded-md bg-accent-soft px-5 py-3 text-[15px]">
          <span className="min-w-0">{tx("A Short from “{title}”", { title: full.title })}</span>
          <button
            type="button"
            className="mb-text-btn"
            onClick={() => void studio.openVideo(full.id)}
          >
            {t("Open the full episode")}
          </button>
        </p>
      ) : null}
      <CheckSection
        studio={studio}
        readiness={readiness}
        onJudge={(key, accepted) => void judge(key, accepted)}
        onOpenScene={onOpenScene}
        onOpenWriting={onOpenWriting}
      />
      <WordsSection
        studio={studio}
        production={production}
        publishing={publishing}
        onSave={saveWords}
      />
      <ThumbnailSection studio={studio} publishing={publishing} />
      {publishing.can_make_shorts ? (
        <ShortsSection
          studio={studio}
          publishing={publishing}
          onMake={makeShort}
          onOpenScene={(sceneId) => onOpenScene(sceneId, "script")}
        />
      ) : null}
      <OriginsSection
        title={studio.video?.title ?? "episode"}
        origins={publishing.origins}
        production={production}
      />
    </StepPage>
  );
};
