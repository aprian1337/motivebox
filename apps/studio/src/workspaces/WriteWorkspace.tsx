import React, { useEffect, useMemo, useState } from "react";
import { MagicWand } from "@phosphor-icons/react";
import { AudioPlayer } from "../components/AudioPlayer.js";
import { SceneThumb } from "../components/editor/SceneThumb.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import { DirectionPicker } from "../components/DirectionPicker.js";
import { DIRECTIONS } from "../lib/directions.js";
import { LengthField } from "../components/LengthField.js";
import { LanguageVersions } from "../components/LanguageVersions.js";
import { OwnVoice } from "../components/booth/OwnVoice.js";
import { ScriptEditor } from "../components/ScriptEditor.js";
import { LevelPicker } from "../components/LevelPicker.js";
import { Step, StepPage, type StepLink } from "../components/Step.js";
import { FinishSummary } from "../components/make/MakeSummary.js";
import { MakeSteps } from "../components/make/MakeSteps.js";
import { CastPanel } from "../components/story/CastPanel.js";
import { Cost } from "../components/billing/Cost.js";
import {
  LONG_EPISODE_SEC,
  lengthText,
  readChapters,
  spokenSeconds,
  spokenWords,
  writeChapters,
} from "../lib/chapters.js";
import type { ResearchSource } from "../lib/description.js";
import { adviceFor } from "../lib/readiness.js";
import { usePublishing } from "../lib/usePublishing.js";
import type { JobStage, Voice, Work } from "../lib/api.js";
import { EMPTY_CAST, linesOf, renameSpeaker, sameName, type StoryLine } from "../lib/story.js";
import { useVoicePreview } from "../lib/useVoicePreview.js";
import { testLine } from "../lib/voices.js";
import type { Studio } from "../lib/useStudio.js";
import { numberLocale, t, tx } from "../lib/i18n.js";

const DEMO_SCRIPT = STARTER_SCENE_DOCUMENT.scenes.map((s) => s.narration_segment).join(" ");

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Swaps the opening of a script: a known hook when it starts with one, else its first sentence. */
export function replaceOpening(script: string, hook: string, hooks: string[]): string {
  const [first, ...rest] = readChapters(script);
  const body = first.text.trimStart();
  const current =
    hooks.find((option) => body.startsWith(option)) ?? body.match(/^[^.!?]*[.!?]+/)?.[0] ?? "";
  const text = `${hook} ${body.slice(current.length).trimStart()}`.trim();
  return writeChapters([{ ...first, text }, ...rest]);
}

/** The work of each step that a text model does. */
const LEVEL_OF: Partial<Record<JobStage, Work>> = {
  research: "research",
  script: "script",
  translate: "translation",
  scene_plan: "scenes",
};

type StepId = "brief" | "sources" | "script" | "narration" | "scenes" | "languages";

export const WriteWorkspace: React.FC<{
  studio: Studio;
  onOpenEditor: () => void;
  /** To where the voice of the project is chosen. */
  onOpenVoice: () => void;
  onOpenPrompt: () => void;
}> = ({ studio, onOpenEditor, onOpenVoice, onOpenPrompt }) => {
  const { production, demo } = studio;
  const script = demo ? DEMO_SCRIPT : studio.script;
  /** Made from another episode, so its words come from there and not from a brief. */
  const translated = Boolean(production?.video.translated_from);
  /** A part of a longer episode, with its words, its voice and its scenes. */
  const short = Boolean(production?.video.short_of);
  const { publishing } = usePublishing(studio);
  const careful = publishing?.readiness.findings.find((f) => f.kind === "sensitive");
  const storedTopic = production?.video.topic_brief ?? "";
  const [topic, setTopic] = useState(
    demo ? t("Why do muscles feel sore two days after training?") : storedTopic
  );
  useEffect(() => {
    if (!demo) setTopic(storedTopic);
  }, [demo, storedTopic]);

  const storedDirection = production?.video.direction ?? null;
  const [direction, setDirection] = useState(storedDirection);
  useEffect(() => setDirection(storedDirection), [storedDirection]);
  /** Characters speak for themselves. Once somebody was cast, it stays a story. */
  const story = Boolean(production?.video.cast) || (!script.trim() && direction === "story");
  /** Whether the next script is one. A story is made up, so there is nothing to look up for it. */
  const storyNext = direction ? direction === "story" : Boolean(production?.video.cast);
  const cast = production?.video.cast ?? production?.channel_cast ?? EMPTY_CAST;
  const preview = useVoicePreview(studio.project?.id ?? "");
  const hear = (name: string, voice: Voice, said?: string) =>
    void preview.play(name, {
      text: (said ?? testLine(production?.video.language ?? "en")).slice(0, 200),
      provider: null,
      model_id: null,
      voice_id: null,
      pronunciation_rules: [],
      character: { voice: voice.voice, pitch: voice.pitch, pace: voice.pace },
    });
  const hearLine = (line: StoryLine, name: string) => {
    const by = line.kind === "said" ? line.by : null;
    const who = by && cast.characters.find((c) => sameName(c.name, by));
    hear(name, who || cast.narrator, line.text);
  };
  const rename = (index: number, name: string) => {
    const before = cast.characters[index].name;
    studio.saveCast({
      ...cast,
      characters: cast.characters.map((c, i) => (i === index ? { ...c, name } : c)),
    });
    if (linesOf(script, before).length) studio.setScript(renameSpeaker(script, before, name));
  };

  const planned = (studio.hasScenes && studio.history.document.direction) || null;
  const writtenAs = (script.trim() && production?.script_direction) || null;

  const research = production?.research as
    { summary?: string; sources?: ResearchSource[] } | null | undefined;
  const sources = research?.sources ?? [];
  const hooks = production?.hook_options ?? [];
  const narration = production?.narration ?? null;
  const scenes = studio.hasScenes ? studio.history.document.scenes : [];
  const scenesStale =
    Boolean(narration) &&
    studio.hasScenes &&
    studio.history.document.audio.narration_asset_id !== narration?.asset_id;

  const words = useMemo(() => spokenWords(script), [script]);
  const opening = useMemo(() => readChapters(script)[0].text.trimStart(), [script]);
  const targetSec = production?.video.target_duration_sec ?? 60;

  const hasLanguages = !demo && studio.hasScenes && (translated || Boolean(narration));

  const running = (stage: string) => studio.activeJobs.find((job) => job.stage === stage);
  const next: JobStage | null = demo
    ? null
    : narration?.matches_script
      ? !studio.hasScenes || scenesStale
        ? "scene_plan"
        : null
      : !translated && !short && !research && !storyNext
        ? "research"
        : !script.trim()
          ? translated
            ? "translate"
            : "script"
          : !narration?.matches_script
            ? "voice"
            : !studio.hasScenes || scenesStale
              ? "scene_plan"
              : null;

  const writing = translated ? "translate" : "script";

  const saveTopic = async () => {
    const value = topic.trim();
    if (!value) setTopic(storedTopic);
    else if (value !== storedTopic) await studio.updateEpisode({ topic_brief: value });
  };

  const making = studio.wholeRun?.status === "running";
  /** AI can do what is left. A translation needs its words read first. */
  const offersRest = !demo && !studio.readOnly && !translated && !short && !studio.hasScenes;
  const [planning, setPlanning] = useState(false);

  const levelFor = (stage: JobStage) => {
    const work = LEVEL_OF[stage];
    return work ? (
      <LevelPicker studio={studio} work={work} disabled={making || Boolean(running(stage))} />
    ) : null;
  };

  const stageButton = (stage: JobStage, label: string, enabled = true) => {
    const job = running(stage);
    const price =
      studio.prices?.[stage as "research" | "script" | "translate" | "voice" | "scene_plan"];
    return (
      <button
        type="button"
        className={`mb-btn mb-btn-lg ${next === stage ? "mb-btn-primary" : ""}`}
        disabled={demo || studio.readOnly || !enabled || making || Boolean(job)}
        onClick={() => void saveTopic().then(() => studio.run(stage))}
      >
        {job ? (
          t("Working on it...")
        ) : (
          <>
            {label}
            <Cost price={price} />
          </>
        )}
      </button>
    );
  };

  const steps: Array<StepLink & { id: StepId }> = [
    ...(translated || short
      ? []
      : [
          {
            id: "brief" as const,
            label: t("Brief"),
            done: Boolean(topic.trim()),
          },
        ]),
    ...(demo || translated || short || (storyNext && !research)
      ? []
      : [
          {
            id: "sources" as const,
            label: t("Sources"),
            done: Boolean(research),
          },
        ]),
    { id: "script", label: t("Script"), done: Boolean(script.trim()) },
    {
      id: "narration",
      label: t("Narration"),
      done: Boolean(narration?.matches_script),
    },
    {
      id: "scenes",
      label: t("Scenes"),
      done: studio.hasScenes && !scenesStale,
    },
    ...(hasLanguages
      ? [
          {
            id: "languages" as const,
            label: t("Languages"),
            done: studio.videos.some(
              (v) =>
                v.translated_from === (production?.video.translated_from ?? production?.video.id)
            ),
            optional: true,
          },
        ]
      : []),
  ];

  return (
    <StepPage steps={steps}>
      {making ? (
        <div className="mt-10">
          <MakeSteps studio={studio} />
        </div>
      ) : offersRest ? (
        <section className="make-rest" aria-labelledby="make-rest">
          <div>
            <h2 id="make-rest">{t("Rather let AI do all of this?")}</h2>
            <p>{t("It goes from here to a finished video without stopping.")}</p>
          </div>
          <button
            type="button"
            className="mb-btn mb-btn-lg"
            disabled={studio.activeJobs.length > 0 || !topic.trim()}
            onClick={() => void saveTopic().then(() => setPlanning(true))}
          >
            <MagicWand size={18} aria-hidden="true" />
            {t("Make the video")}
          </button>
        </section>
      ) : null}
      {planning ? (
        <FinishSummary
          studio={studio}
          onClose={() => setPlanning(false)}
          onStarted={onOpenPrompt}
        />
      ) : null}
      {translated || short ? null : (
        <Step
          id="brief"
          title={t("Brief")}
          hint={
            storyNext
              ? t("What happens in the story and who is in it, in {length}.", {
                  length: lengthText(targetSec),
                })
              : production
                ? t("What the episode has to explain, in {targetSec}.", {
                    targetSec: lengthText(targetSec),
                  })
                : t("What the episode has to explain.")
          }
          progress={running("research")?.progressPct}
          error={studio.failureOf("research")}
          action={
            demo || storyNext ? null : (
              <>
                {stageButton("research", research ? t("Find sources again") : t("Find sources"))}
                {levelFor("research")}
              </>
            )
          }
        >
          <textarea
            aria-label={t("Brief")}
            className="mb-textarea mb-script !min-h-16"
            value={topic}
            readOnly={demo || studio.readOnly}
            onChange={(e) => setTopic(e.target.value)}
            onBlur={() => void saveTopic()}
          />
          {careful && !careful.accepted && !demo ? (
            <p role="status" className="mt-5 rounded-md bg-muted px-5 py-4 text-[15px]">
              <strong className="block">{adviceFor(careful).title}</strong>
              <span className="text-ink-secondary">{adviceFor(careful).why}</span>
            </p>
          ) : null}
          {production ? (
            <div className="mt-5 max-w-[240px]">
              <label className="mb-label" htmlFor="episode-length">
                {t("Length")}
              </label>
              <LengthField
                id="episode-length"
                value={targetSec}
                disabled={studio.readOnly}
                onChange={(seconds) =>
                  void studio
                    .updateEpisode({ target_duration_sec: seconds })
                    .then(() => studio.reloadBilling())
                }
              />
            </div>
          ) : null}
          {production ? (
            <DirectionPicker
              value={direction}
              settled={writtenAs ?? planned}
              disabled={
                studio.readOnly || Boolean(running("script")) || Boolean(running("scene_plan"))
              }
              onChange={(choice) => {
                setDirection(choice);
                void studio.updateEpisode({ direction: choice });
              }}
            />
          ) : null}
        </Step>
      )}

      {research ? (
        <Step
          id="sources"
          title={t("Sources")}
          hint={t("Check these before you trust a claim. The script is written from them.")}
        >
          {research.summary ? (
            <p className="max-w-[66ch] text-[17px] leading-relaxed whitespace-pre-line">
              {research.summary}
            </p>
          ) : null}
          {sources.length > 0 ? (
            <ul className="mt-6 grid gap-2">
              {sources.map((source) => (
                <li key={source.url}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-md bg-muted px-5 py-4 transition-colors hover:bg-line"
                  >
                    <span className="block font-semibold">
                      {source.title || domainOf(source.url)}
                    </span>
                    <span className="text-sm text-ink-secondary">{domainOf(source.url)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-[15px] text-warn">
              {t(
                "No sources came back. Check the claims yourself, or make the brief more specific."
              )}
            </p>
          )}
        </Step>
      ) : null}

      <Step
        id="script"
        title={t("Script")}
        hint={
          script.trim()
            ? t("{toLocaleString} words, about {words} spoken.", {
                toLocaleString: words.toLocaleString(numberLocale()),
                words: lengthText(spokenSeconds(words)),
              })
            : translated
              ? t("Being translated from the original.")
              : storyNext
                ? t("Written from the brief, or by you.")
                : t("Written from the brief and its sources, or by you.")
        }
        progress={running(writing)?.progressPct}
        error={studio.failureOf(writing, "short")}
        action={
          demo ? null : (
            <>
              {translated
                ? stageButton("translate", script.trim() ? t("Translate it again") : t("Translate"))
                : stageButton("script", script.trim() ? t("Write it again") : t("Write script"))}
              {levelFor(writing)}
              {script.trim() ? (
                <span className="text-sm text-ink-secondary">
                  {translated
                    ? t("This replaces the words here and in the scenes.")
                    : t("This replaces the script above.")}
                </span>
              ) : null}
            </>
          )
        }
      >
        {story && !translated && !demo ? (
          <CastPanel
            cast={cast}
            script={script}
            readOnly={studio.readOnly}
            preview={preview}
            onHear={hear}
            onChange={studio.saveCast}
            onRename={rename}
          />
        ) : null}
        {hooks.length > 0 && !story ? (
          <fieldset className="mb-8">
            <legend className="mb-3 text-[15px] font-bold">{t("Opening line")}</legend>
            <div className="grid gap-2">
              {hooks.map((hook) => (
                <label key={hook} className="mb-hook" data-selected={opening.startsWith(hook)}>
                  <input
                    type="radio"
                    name="opening-hook"
                    checked={opening.startsWith(hook)}
                    onChange={() => studio.setScript(replaceOpening(script, hook, hooks))}
                  />
                  <span>{hook}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <ScriptEditor
          script={script}
          readOnly={demo || studio.readOnly}
          long={targetSec >= LONG_EPISODE_SEC}
          onChange={(next) => {
            studio.setScript(next);
            // Whoever writes the first line themselves has a story from then on.
            if (story && !production?.video.cast) studio.saveCast(cast);
          }}
          story={story ? { cast, onHear: hearLine, hearing: preview.active } : undefined}
        />
        {story && !studio.readOnly && !demo ? (
          <p className="story-hint">
            {t("Enter starts the next line and hands it to the other character.")}
          </p>
        ) : null}
        {writtenAs && direction && direction !== writtenAs ? (
          <p role="status" className="mt-4 text-[15px] text-ink-secondary">
            {tx("The script was written as {name}. Write it again to change that.", {
              name: DIRECTIONS[writtenAs].name,
            })}
          </p>
        ) : null}
      </Step>

      <Step
        id="narration"
        title={t("Narration")}
        hint={
          story
            ? t("Every character in their own voice. Actions become a short silence.")
            : t("Recorded in the project's voice, or by you. Every word gets its caption.")
        }
        progress={(running("voice") ?? running("transcribe"))?.progressPct}
        error={studio.failureOf("voice", "transcribe")}
        action={
          demo ? null : (
            <>
              {stageButton(
                "voice",
                narration ? t("Record again") : t("Record narration"),
                Boolean(script.trim()) && !running("transcribe")
              )}
              {studio.readOnly || story ? null : (
                <button type="button" className="mb-text-btn text-sm" onClick={onOpenVoice}>
                  {t("Choose another voice")}
                </button>
              )}
              <OwnVoice
                studio={studio}
                script={script}
                targetSec={targetSec}
                busy={making || Boolean(running("voice"))}
              />
            </>
          )
        }
      >
        {narration ? (
          <>
            <AudioPlayer
              key={narration.asset_id}
              src={narration.url}
              durationMs={narration.duration_ms}
            />
            {!narration.matches_script ? (
              <p className="mt-4 text-[15px] text-warn">
                {t("The script changed after this was recorded. Record it again before exporting.")}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-[15px] text-ink-secondary">
            {demo
              ? t("The demo has captions but no recorded voice.")
              : translated && studio.hasScenes
                ? t(
                    "Read the script first. Until you record it, the editor plays the original voice."
                  )
                : t("Nothing recorded yet.")}
          </p>
        )}
      </Step>

      <Step
        id="scenes"
        title={t("Scenes")}
        hint={
          story
            ? t("Cut to what the characters say and do, in the project's look.")
            : t("Cut to the narration, in the project's look and with its host.")
        }
        progress={running("scene_plan")?.progressPct}
        error={studio.failureOf("scene_plan")}
        action={
          <>
            {studio.hasScenes ? (
              <button
                type="button"
                className={`mb-btn mb-btn-lg ${next === null ? "mb-btn-primary" : ""}`}
                onClick={onOpenEditor}
              >
                {t("Open the editor")}
              </button>
            ) : null}
            {demo
              ? null
              : stageButton(
                  "scene_plan",
                  studio.hasScenes ? t("Plan scenes again") : t("Plan scenes"),
                  Boolean(narration)
                )}
            {demo ? null : levelFor("scene_plan")}
            {studio.hasScenes && !demo ? (
              <span className="text-sm text-ink-secondary">
                {t("Undo in the editor brings these scenes back.")}
              </span>
            ) : null}
          </>
        }
      >
        {scenesStale ? (
          <p className="mb-5 text-[15px] text-warn">
            {t(
              "These scenes were cut to an older recording. Plan them again to match the new one."
            )}
          </p>
        ) : null}
        {scenes.length > 0 ? (
          <ol className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-3">
            {scenes.map((scene) => (
              <li key={scene.scene_id} className="w-[132px] shrink-0">
                <div className="overflow-hidden rounded-md">
                  <SceneThumb
                    document={studio.history.document}
                    scene={scene}
                    assetUrls={studio.assetUrls}
                  />
                </div>
                <p className="mt-2 line-clamp-3 text-sm text-ink-secondary">
                  {scene.narration_segment}
                </p>
              </li>
            ))}
          </ol>
        ) : narration ? null : (
          <p className="mb-8 text-[15px] text-ink-secondary">
            {t("They are planned once the narration is recorded.")}
          </p>
        )}
        {planned && direction && direction !== planned ? (
          <p role="status" className="mt-4 text-[15px] text-ink-secondary">
            {tx("The scenes above were directed as {name}. Plan them again to change that.", {
              name: DIRECTIONS[planned].name,
            })}
          </p>
        ) : null}
      </Step>

      {hasLanguages ? (
        <Step
          id="languages"
          title={t("Languages")}
          hint={t(
            "Only if you want this episode in another language too. The scenes and the voice stay the same, and you read the words before they are recorded."
          )}
          action={
            <button
              type="button"
              className={`mb-btn mb-btn-lg ${next === null ? "mb-btn-primary" : ""}`}
              onClick={onOpenEditor}
            >
              {t("Continue to the editor")}
            </button>
          }
        >
          <LanguageVersions studio={studio} />
        </Step>
      ) : null}
    </StepPage>
  );
};
