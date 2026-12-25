import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { ArrowLeft } from "@phosphor-icons/react";
import {
  AUDIO_TAGS,
  MotiveboxComposition,
  calculateDurationInFrames,
} from "@motivebox/compositions";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { EpisodeCard } from "../components/EpisodeCard.js";
import { PlayerControls } from "../components/PlayerControls.js";
import { EXAMPLE_IDS, exampleOf, exampleTongue, type Example } from "../examples/index.js";
import { DIRECTIONS } from "../lib/directions.js";
import { SOUNDS_URL } from "../lib/audioCatalog.js";
import { t } from "../lib/i18n.js";
import { useSubmit } from "../lib/useSubmit.js";
import type { Studio } from "../lib/useStudio.js";

const lengthOf = (example: Example) =>
  t("{seconds} seconds", { seconds: Math.round(example.durationMs / 1000) });

const FIRST_FRAME = 45;

const ExamplePage: React.FC<{ studio: Studio; example: Example; onClose: () => void }> = ({
  studio,
  example,
  onClose,
}) => {
  const [player, setPlayer] = useState<PlayerRef | null>(null);
  const form = useSubmit(
    () => studio.makeFromExample(example.id),
    () => undefined
  );
  const { document } = example;
  const { fps, width, height } = document.canvas;
  const frames = calculateDurationInFrames(document);
  const inputProps = useMemo(
    () => ({
      document,
      assetUrls: example.assetUrls,
      includeAudioPreview: true,
      soundsUrl: SOUNDS_URL,
    }),
    [document, example.assetUrls]
  );
  const seek = useCallback(
    (ms: number) => player?.seekTo(Math.round((ms / 1000) * fps)),
    [fps, player]
  );
  const wide = example.aspect === "16:9";

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <>
      <button
        type="button"
        className="mb-text-btn mb-5 inline-flex items-center gap-1.5"
        onClick={onClose}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {t("All examples")}
      </button>
      <article className="mb-example-page" data-wide={wide}>
        <div className="min-w-0">
          <div className="mb-example-film" style={{ aspectRatio: `${width} / ${height}` }}>
            <ErrorBoundary title={t("The video could not be shown.")}>
              <Player
                ref={setPlayer}
                component={MotiveboxComposition}
                inputProps={inputProps}
                numberOfSharedAudioTags={AUDIO_TAGS}
                initialFrame={FIRST_FRAME}
                durationInFrames={frames}
                fps={fps}
                compositionWidth={width}
                compositionHeight={height}
                acknowledgeRemotionLicense
                clickToPlay
                style={{ width: "100%", height: "100%" }}
              />
            </ErrorBoundary>
          </div>
          <PlayerControls player={player} fps={fps} frames={frames} onSeek={seek} />
        </div>
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.9rem,3.2vw,2.75rem)] leading-[1.05] font-extrabold tracking-[-0.035em]">
            {example.title}
          </h1>
          <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-ink-secondary">
            {example.brief}
          </p>
          {studio.demo ? (
            <p className="mt-6 max-w-[52ch] rounded-md bg-accent-soft px-5 py-3 text-[15px]">
              {t("With an account, one press makes this your own episode to change.")}
            </p>
          ) : (
            <form onSubmit={(e) => void form.onSubmit(e)}>
              <button
                type="submit"
                className="mb-btn mb-btn-primary mb-btn-lg mt-6"
                disabled={form.busy || studio.readOnly || !studio.project}
              >
                {form.busy ? t("Making a copy...") : t("Use this example")}
              </button>
              <p className="mt-3 max-w-[52ch] text-sm text-ink-secondary">
                {studio.project
                  ? t(
                      "Free. You get a copy in the look of {name}, and record it in your own voice.",
                      { name: studio.project.name }
                    )
                  : t("Create a project first, the copy goes in there.")}
              </p>
              {form.error ? (
                <p role="alert" className="mt-3 text-[15px] text-err">
                  {form.error}
                </p>
              ) : null}
            </form>
          )}
          <dl className="mb-example-facts">
            <div>
              <dt>{t("Direction")}</dt>
              <dd>
                <b>{DIRECTIONS[example.direction].name}.</b> {DIRECTIONS[example.direction].line}
              </dd>
            </div>
            <div>
              <dt>{t("Shape")}</dt>
              <dd>
                {wide ? t("Wide, for YouTube") : t("Upright, for Shorts, Reels and TikTok")},{" "}
                {lengthOf(example)}
              </dd>
            </div>
            <div>
              <dt>{t("Sources")}</dt>
              <dd>
                {example.sources.map((source) => (
                  <span key={source} className="block">
                    {source}
                  </span>
                ))}
              </dd>
            </div>
          </dl>
          <h2 className="mt-9 mb-3 text-[17px] font-bold">{t("Scene by scene")}</h2>
          <ol className="mb-example-scenes">
            {document.scenes.map((scene, i) => (
              <li key={scene.scene_id}>
                <button
                  type="button"
                  onClick={() => {
                    seek(scene.start_ms);
                    player?.play();
                  }}
                >
                  <span className="mb-mono">{i + 1}</span>
                  {scene.narration_segment}
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[52ch] text-sm text-ink-secondary">
            {t(
              "Make the topic your own before you post. Platforms do not pay for videos that many channels share."
            )}
          </p>
        </div>
      </article>
    </>
  );
};

/** Covers of the examples, upright ones first. They play under the pointer. */
export const ExampleCovers: React.FC<{ onOpen: (id: string) => void }> = ({ onOpen }) => {
  const examples = useMemo(() => EXAMPLE_IDS.map((id) => exampleOf(id, exampleTongue())), []);
  return (["9:16", "16:9"] as const).map((aspect) => (
    <ul key={aspect} className="mb-covers mb-10" data-wide={aspect === "16:9"}>
      {examples
        .filter((example) => example.aspect === aspect)
        .map((example) => (
          <EpisodeCard
            key={example.id}
            title={example.title}
            note={`${DIRECTIONS[example.direction].name}, ${lengthOf(example)}`}
            cover={example.document}
            color={example.document.style_tokens.surface_color}
            assetUrls={example.assetUrls}
            wide={aspect === "16:9"}
            onOpen={() => onOpen(example.id)}
          />
        ))}
    </ul>
  ));
};

/** Finished videos to watch, take apart and start from. */
export const ExamplesWorkspace: React.FC<{
  studio: Studio;
  openId: string | null;
  onOpen: (id: string | null) => void;
}> = ({ studio, openId, onOpen }) => {
  const open = useMemo(() => (openId ? exampleOf(openId, exampleTongue()) : null), [openId]);
  if (open) {
    return (
      <ExamplePage key={open.id} studio={studio} example={open} onClose={() => onOpen(null)} />
    );
  }
  return (
    <>
      <h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-tight font-extrabold tracking-[-0.04em]">
        {t("Examples")}
      </h1>
      <p className="mt-2 mb-8 max-w-[60ch] text-[17px] text-ink-secondary">
        {t("Watch one, see how it is built, and make a copy to change.")}
      </p>
      <ExampleCovers onOpen={onOpen} />
    </>
  );
};
