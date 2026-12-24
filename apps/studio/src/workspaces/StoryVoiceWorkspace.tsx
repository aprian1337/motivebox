import React, { useEffect, useMemo, useState } from "react";
import { AudioPlayer } from "../components/AudioPlayer.js";
import { STARTER_SCENE_DOCUMENT } from "../lib/sampleProject.js";
import { formatTimecode, type JobStage } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";

interface ResearchSource {
  title: string;
  url: string;
  snippet?: string;
}

const DEMO_SCRIPT = STARTER_SCENE_DOCUMENT.scenes.map((s) => s.narration_segment).join(" ");
const WORDS_PER_MINUTE = 150;

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Swaps the opening of a script: a known hook when it starts with one, else its first sentence. */
export function replaceOpening(script: string, hook: string, hooks: string[]): string {
  const body = script.trimStart();
  const current =
    hooks.find((option) => body.startsWith(option)) ?? body.match(/^[^.!?]*[.!?]+/)?.[0] ?? "";
  return `${hook} ${body.slice(current.length).trimStart()}`.trim();
}

const Section: React.FC<{
  title: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  error?: string | null;
  children: React.ReactNode;
}> = ({ title, hint, action, error, children }) => (
  <section className="mb-story-section" aria-label={title}>
    <div>
      <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] text-ink">
        {title}
      </h2>
      {hint ? <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{hint}</p> : null}
    </div>
    <div className="min-w-0">
      {children}
      {error ? (
        <p role="alert" className="mt-3 text-xs leading-relaxed text-err">
          {error}
        </p>
      ) : null}
      {action ? <div className="mt-4 flex flex-wrap items-center gap-3">{action}</div> : null}
    </div>
  </section>
);

export const StoryVoiceWorkspace: React.FC<{
  studio: Studio;
  onOpenCanvas: () => void;
}> = ({ studio, onOpenCanvas }) => {
  const { production, demo } = studio;
  const script = demo ? DEMO_SCRIPT : studio.script;
  const storedTopic = production?.video.topic_brief ?? "";
  const [topic, setTopic] = useState(
    demo ? "Why do muscles feel sore two days after training?" : storedTopic
  );
  useEffect(() => {
    if (!demo) setTopic(storedTopic);
  }, [demo, storedTopic]);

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

  const words = useMemo(() => script.trim().split(/\s+/).filter(Boolean).length, [script]);
  const spokenMs = (words / WORDS_PER_MINUTE) * 60_000;

  const running = (stage: string) => studio.activeJobs.find((job) => job.stage === stage);
  const next: JobStage | null = demo
    ? null
    : !research
      ? "research"
      : !script.trim()
        ? "script"
        : !narration?.matches_script
          ? "voice"
          : !studio.hasScenes || scenesStale
            ? "scene_plan"
            : null;

  const saveTopic = async () => {
    const value = topic.trim();
    if (!value) setTopic(storedTopic);
    else if (value !== storedTopic) await studio.updateEpisode({ topic_brief: value });
  };

  const stageButton = (stage: JobStage, label: string, enabled = true) => {
    const job = running(stage);
    return (
      <button
        type="button"
        className={`mb-btn mb-btn-lg ${next === stage ? "mb-btn-primary" : ""}`}
        disabled={demo || !enabled || Boolean(job)}
        onClick={() => void saveTopic().then(() => studio.run(stage))}
      >
        {job ? `${label}, ${job.progressPct}%` : label}
      </button>
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1040px] px-4 pb-24 md:px-8">
      <Section
        title="Brief"
        hint="What the episode has to explain."
        action={
          !demo ? stageButton("research", research ? "Find sources again" : "Find sources") : null
        }
        error={studio.failureOf("research")}
      >
        <textarea
          aria-label="Brief"
          className="mb-textarea"
          value={topic}
          readOnly={demo}
          onChange={(e) => setTopic(e.target.value)}
          onBlur={() => void saveTopic()}
        />
        {!demo && production ? (
          <p className="mt-2 text-xs text-ink-muted">
            {production.video.target_duration_sec} seconds, {production.video.aspect_ratio}
          </p>
        ) : null}
      </Section>

      {research ? (
        <Section title="Sources" hint="Read these before you trust a claim. The script uses them.">
          {research.summary ? (
            <p className="max-w-[68ch] text-[13px] leading-relaxed whitespace-pre-line text-ink">
              {research.summary}
            </p>
          ) : null}
          {sources.length > 0 ? (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {sources.map((source) => (
                <li key={source.url} className="py-2.5">
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[13px] font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-accent"
                  >
                    {source.title || domainOf(source.url)}
                  </a>
                  <p className="mt-0.5 text-xs text-ink-muted">{domainOf(source.url)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-warn">
              No sources came back. Check the claims yourself, or make the brief more specific.
            </p>
          )}
        </Section>
      ) : null}

      <Section
        title="Script"
        hint={
          script.trim()
            ? `${words} words, about ${Math.round(spokenMs / 1000)} seconds spoken.`
            : "Written from the brief and its sources. You can also write your own."
        }
        action={
          <>
            {stageButton("script", script.trim() ? "Write it again" : "Write script")}
            {script.trim() && !demo ? (
              <span className="text-xs text-ink-muted">Writing again replaces this script.</span>
            ) : null}
          </>
        }
        error={studio.failureOf("script")}
      >
        {hooks.length > 0 ? (
          <fieldset className="mb-4">
            <legend className="mb-label mb-1.5">Opening line</legend>
            <div className="divide-y divide-line border-y border-line">
              {hooks.map((hook) => (
                <label
                  key={hook}
                  className="mb-hook-row"
                  data-selected={script.trimStart().startsWith(hook)}
                >
                  <input
                    type="radio"
                    name="opening-hook"
                    checked={script.trimStart().startsWith(hook)}
                    onChange={() => studio.setScript(replaceOpening(script, hook, hooks))}
                  />
                  <span>{hook}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <textarea
          aria-label="Script"
          className="mb-textarea mb-script"
          value={script}
          readOnly={demo}
          placeholder="Write exactly what should be said."
          onChange={(e) => studio.setScript(e.target.value)}
        />
      </Section>

      <Section
        title="Narration"
        hint="Recorded with the project's voice. Captions follow every word."
        action={stageButton(
          "voice",
          narration ? "Record again" : "Record narration",
          Boolean(script.trim())
        )}
        error={studio.failureOf("voice")}
      >
        {narration ? (
          <>
            <AudioPlayer
              key={narration.asset_id}
              src={narration.url}
              durationMs={narration.duration_ms}
            />
            {!narration.matches_script ? (
              <p className="mt-2 text-xs text-warn">
                The script changed after this was recorded. Record it again before exporting.
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-[13px] text-ink-secondary">
            {demo ? "The demo has captions but no recorded voice." : "Nothing recorded yet."}
          </p>
        )}
      </Section>

      <Section
        title="Scenes"
        hint="Cut to the narration, using the project's look and host."
        action={
          <>
            {!demo
              ? stageButton(
                  "scene_plan",
                  studio.hasScenes ? "Plan scenes again" : "Plan scenes",
                  Boolean(narration)
                )
              : null}
            {studio.hasScenes ? (
              <button
                type="button"
                className={`mb-btn mb-btn-lg ${next === null ? "mb-btn-primary" : ""}`}
                onClick={onOpenCanvas}
              >
                Open canvas
              </button>
            ) : null}
            {studio.hasScenes && !demo ? (
              <span className="text-xs text-ink-muted">
                Planning again replaces these scenes. Undo on the canvas brings them back.
              </span>
            ) : null}
          </>
        }
        error={studio.failureOf("scene_plan")}
      >
        {scenesStale ? (
          <p className="mb-3 text-xs text-warn">
            These scenes were cut to an older recording. Plan them again to match the new one.
          </p>
        ) : null}
        {scenes.length > 0 ? (
          <ol className="divide-y divide-line border-y border-line">
            {scenes.map((scene) => (
              <li key={scene.scene_id} className="grid grid-cols-[72px_1fr] gap-3 py-2.5">
                <span className="mb-mono pt-px text-xs text-ink-muted">
                  {formatTimecode(scene.start_ms)}
                </span>
                <span className="text-[13px] leading-relaxed text-ink">
                  {scene.narration_segment}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-[13px] text-ink-secondary">No scenes yet.</p>
        )}
      </Section>
    </div>
  );
};
