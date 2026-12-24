import React, { useEffect, useMemo, useState } from "react";
import { Check } from "@phosphor-icons/react";
import { AudioPlayer } from "../components/AudioPlayer.js";
import { SceneThumb } from "../components/editor/SceneThumb.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import { DirectionPicker } from "../components/DirectionPicker.js";
import { DIRECTIONS } from "../lib/directions.js";
import { LengthField } from "../components/LengthField.js";
import { LanguageVersions } from "../components/LanguageVersions.js";
import { RecordingUpload } from "../components/RecordingUpload.js";
import { ScriptEditor } from "../components/ScriptEditor.js";
import { WholeEpisode } from "../components/WholeEpisode.js";
import { Cost } from "../components/billing/Cost.js";
import {
  LONG_EPISODE_SEC,
  lengthText,
  readChapters,
  spokenSeconds,
  spokenWords,
  writeChapters,
} from "../lib/chapters.js";
import type { JobStage } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";

interface ResearchSource {
  title: string;
  url: string;
  snippet?: string;
}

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

type StepId = "brief" | "sources" | "script" | "narration" | "scenes" | "languages";

const Step: React.FC<{
  id: StepId;
  title: string;
  hint: string;
  action?: React.ReactNode;
  progress?: number;
  error?: string | null;
  children: React.ReactNode;
}> = ({ id, title, hint, action, progress, error, children }) => (
  <section id={id} aria-label={title} className="mb-step">
    <h2>{title}</h2>
    <p className="mt-2 mb-6 max-w-[60ch] text-[15px] text-ink-secondary">{hint}</p>
    {children}
    {progress !== undefined ? (
      <div role="progressbar" aria-label={title} aria-valuenow={progress} className="mb-meter mt-6">
        <i style={{ width: `${Math.max(4, progress)}%` }} />
      </div>
    ) : null}
    {error ? (
      <p role="alert" className="mt-4 text-[15px] text-err">
        {error}
      </p>
    ) : null}
    {action ? <div className="mt-6 flex flex-wrap items-center gap-3">{action}</div> : null}
  </section>
);

export const WriteWorkspace: React.FC<{
  studio: Studio;
  onOpenEditor: () => void;
}> = ({ studio, onOpenEditor }) => {
  const { production, demo } = studio;
  const script = demo ? DEMO_SCRIPT : studio.script;
  /** Made from another episode, so its words come from there and not from a brief. */
  const translated = Boolean(production?.video.translated_from);
  const storedTopic = production?.video.topic_brief ?? "";
  const [topic, setTopic] = useState(
    demo ? "Why do muscles feel sore two days after training?" : storedTopic
  );
  useEffect(() => {
    if (!demo) setTopic(storedTopic);
  }, [demo, storedTopic]);

  const storedDirection = production?.video.direction ?? null;
  const [direction, setDirection] = useState(storedDirection);
  useEffect(() => setDirection(storedDirection), [storedDirection]);
  const planned = (studio.hasScenes && studio.history.document.direction) || null;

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
      : !translated && !research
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
  const offersWhole =
    !demo &&
    !studio.readOnly &&
    (making || (studio.labs.includes("hands_off") && !studio.hasScenes));

  const stageButton = (stage: JobStage, label: string, enabled = true) => {
    const job = running(stage);
    const price =
      studio.prices?.[stage as "research" | "script" | "translate" | "voice" | "scene_plan"];
    return (
      <button
        type="button"
        className={`mb-btn mb-btn-lg ${next === stage && !offersWhole ? "mb-btn-primary" : ""}`}
        disabled={demo || studio.readOnly || !enabled || making || Boolean(job)}
        onClick={() => void saveTopic().then(() => studio.run(stage))}
      >
        {job ? (
          "Working on it..."
        ) : (
          <>
            {label}
            <Cost price={price} />
          </>
        )}
      </button>
    );
  };

  const steps: Array<{ id: StepId; label: string; done: boolean }> = [
    ...(translated ? [] : [{ id: "brief" as const, label: "Brief", done: Boolean(topic.trim()) }]),
    ...(demo || translated
      ? []
      : [{ id: "sources" as const, label: "Sources", done: Boolean(research) }]),
    { id: "script", label: "Script", done: Boolean(script.trim()) },
    {
      id: "narration",
      label: "Narration",
      done: Boolean(narration?.matches_script),
    },
    { id: "scenes", label: "Scenes", done: studio.hasScenes && !scenesStale },
    ...(hasLanguages
      ? [
          {
            id: "languages" as const,
            label: "Languages",
            done: studio.videos.some((v) => v.translated_from),
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto grid w-full max-w-[1080px] flex-1 px-4 md:px-8 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-16">
      <nav aria-label="Steps" className="hidden pt-12 lg:block">
        <ol className="sticky top-28 grid gap-1">
          {steps.map((step) => (
            <li key={step.id}>
              <a href={`#${step.id}`} className="flex min-h-11 items-center gap-3 font-semibold">
                <span
                  className={`grid h-6 w-6 place-items-center rounded-full ${
                    step.done ? "bg-ink text-canvas" : "border-2 border-line-strong"
                  }`}
                >
                  {step.done ? <Check size={13} weight="bold" aria-label="Done" /> : null}
                </span>
                <span className={step.done ? "" : "text-ink-secondary"}>{step.label}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="min-w-0 max-w-[720px] pb-24">
        {offersWhole ? (
          <WholeEpisode studio={studio} onStart={() => saveTopic().then(studio.makeWholeEpisode)} />
        ) : null}
        {translated ? null : (
          <Step
            id="brief"
            title="Brief"
            hint={
              production
                ? `What the episode has to explain, in ${lengthText(targetSec)}.`
                : "What the episode has to explain."
            }
            progress={running("research")?.progressPct}
            error={studio.failureOf("research")}
            action={
              demo
                ? null
                : stageButton("research", research ? "Find sources again" : "Find sources")
            }
          >
            <textarea
              aria-label="Brief"
              className="mb-textarea mb-script !min-h-16"
              value={topic}
              readOnly={demo || studio.readOnly}
              onChange={(e) => setTopic(e.target.value)}
              onBlur={() => void saveTopic()}
            />
            {production ? (
              <div className="mt-5 max-w-[240px]">
                <label className="mb-label" htmlFor="episode-length">
                  Length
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
          </Step>
        )}

        {research ? (
          <Step
            id="sources"
            title="Sources"
            hint="Check these before you trust a claim. The script is written from them."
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
                No sources came back. Check the claims yourself, or make the brief more specific.
              </p>
            )}
          </Step>
        ) : null}

        <Step
          id="script"
          title="Script"
          hint={
            script.trim()
              ? `${words.toLocaleString("en")} words, about ${lengthText(spokenSeconds(words))} spoken.`
              : translated
                ? "Being translated from the original."
                : "Written from the brief and its sources, or by you."
          }
          progress={running(writing)?.progressPct}
          error={studio.failureOf(writing)}
          action={
            demo ? null : (
              <>
                {translated
                  ? stageButton("translate", script.trim() ? "Translate it again" : "Translate")
                  : stageButton("script", script.trim() ? "Write it again" : "Write script")}
                {script.trim() ? (
                  <span className="text-sm text-ink-secondary">
                    {translated
                      ? "This replaces the words here and in the scenes."
                      : "This replaces the script above."}
                  </span>
                ) : null}
              </>
            )
          }
        >
          {hooks.length > 0 ? (
            <fieldset className="mb-8">
              <legend className="mb-3 text-[15px] font-bold">Opening line</legend>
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
            onChange={studio.setScript}
          />
        </Step>

        <Step
          id="narration"
          title="Narration"
          hint="Recorded in the project's voice, or by you. Every word gets its caption."
          progress={(running("voice") ?? running("transcribe"))?.progressPct}
          error={studio.failureOf("voice", "transcribe")}
          action={
            demo ? null : (
              <>
                {stageButton(
                  "voice",
                  narration ? "Record again" : "Record narration",
                  Boolean(script.trim()) && !running("transcribe")
                )}
                <RecordingUpload studio={studio} busy={making || Boolean(running("voice"))} />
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
                  The script changed after this was recorded. Record it again before exporting.
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-[15px] text-ink-secondary">
              {demo
                ? "The demo has captions but no recorded voice."
                : translated && studio.hasScenes
                  ? "Read the script first. Until you record it, the editor plays the original voice."
                  : "Nothing recorded yet."}
            </p>
          )}
        </Step>

        <Step
          id="scenes"
          title="Scenes"
          hint="Cut to the narration, in the project's look and with its host."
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
                  Open the editor
                </button>
              ) : null}
              {demo
                ? null
                : stageButton(
                    "scene_plan",
                    studio.hasScenes ? "Plan scenes again" : "Plan scenes",
                    Boolean(narration)
                  )}
              {studio.hasScenes && !demo ? (
                <span className="text-sm text-ink-secondary">
                  Undo in the editor brings these scenes back.
                </span>
              ) : null}
            </>
          }
        >
          {scenesStale ? (
            <p className="mb-5 text-[15px] text-warn">
              These scenes were cut to an older recording. Plan them again to match the new one.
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
              They are planned once the narration is recorded.
            </p>
          )}
          {demo || translated ? null : (
            <DirectionPicker
              value={direction}
              planned={planned}
              disabled={studio.readOnly || Boolean(running("scene_plan"))}
              onChange={(choice) => {
                setDirection(choice);
                void studio.updateEpisode({ direction: choice });
              }}
            />
          )}
          {planned && direction && direction !== planned ? (
            <p role="status" className="mt-4 text-[15px] text-ink-secondary">
              The scenes above were directed as {DIRECTIONS[planned].name}. Plan them again to
              change that.
            </p>
          ) : null}
        </Step>

        {hasLanguages ? (
          <Step
            id="languages"
            title="Languages"
            hint="The same scenes and the same voice, in another language. You read the words before they are recorded."
          >
            <LanguageVersions studio={studio} />
          </Step>
        ) : null}
      </div>
    </div>
  );
};
