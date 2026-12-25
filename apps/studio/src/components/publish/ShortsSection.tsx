import React, { useMemo, useState } from "react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import type { Moment, PublishingResponse } from "../../lib/api.js";
import { clockText } from "../../lib/chapters.js";
import type { Publishing } from "../../lib/usePublishing.js";
import type { Studio } from "../../lib/useStudio.js";
import { Cost } from "../billing/Cost.js";
import { LevelPicker } from "../LevelPicker.js";
import { SceneThumb } from "../editor/SceneThumb.js";
import { Step } from "../Step.js";
import { t, tx } from "../../lib/i18n.js";

const MAX_HOOK = 70;
const MAX_TITLE = 100;

type MadeShort = PublishingResponse["shorts"][number];

const isMaking = ({ status }: MadeShort) => status === "queued" || status === "running";
const hasFailed = ({ status }: MadeShort) => status === "failed" || status === "dead_letter";

/** The first scene of a moment the way the Short will open. */
const Opening: React.FC<{ studio: Studio; moment: Moment; hook: string }> = ({
  studio,
  moment,
  hook,
}) => {
  const { document } = studio.history;
  const upright = useMemo<SceneDocumentV1>(
    () => ({ ...document, canvas: { ...document.canvas, width: 1080, height: 1920 } }),
    [document]
  );
  const scene = useMemo(() => {
    const first = document.scenes.find((s) => s.scene_id === moment.first_scene_id);
    return (
      first && {
        ...first,
        overlay: first.custom ? first.overlay : { ...first.overlay, headline: hook },
      }
    );
  }, [document.scenes, hook, moment.first_scene_id]);
  return scene ? (
    <SceneThumb document={upright} scene={scene} assetUrls={studio.assetUrls} />
  ) : null;
};

const MomentCard: React.FC<{
  studio: Studio;
  moment: Moment;
  made?: MadeShort;
  onMake: Publishing["makeShort"];
  onOpenScene: (sceneId: string) => void;
}> = ({ studio, moment, made, onMake, onOpenScene }) => {
  const [title, setTitle] = useState(moment.title);
  const [hook, setHook] = useState(moment.hook);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = moment.first_scene_id;

  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      await onMake({
        first_scene_id: moment.first_scene_id,
        last_scene_id: moment.last_scene_id,
        title: title.trim(),
        hook: hook.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="grid grid-cols-[88px_minmax(0,1fr)] gap-4 border-t border-line py-6 sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-6">
      <div className="self-start overflow-hidden rounded-md">
        <Opening studio={studio} moment={moment} hook={hook} />
      </div>
      <div className="min-w-0">
        <p className="mb-mono text-sm text-ink-secondary">
          {tx("{startms} to {endms}, {round} s", {
            startms: clockText(moment.start_ms),
            endms: clockText(moment.end_ms),
            round: Math.round((moment.end_ms - moment.start_ms) / 1000),
          })}
        </p>
        <p className="mt-1 mb-4 text-[15px]">{moment.why}</p>
        <div className="mb-field">
          <label className="mb-label" htmlFor={`short-title-${id}`}>
            {t("Title")}
          </label>
          <input
            id={`short-title-${id}`}
            className="mb-input"
            value={title}
            maxLength={MAX_TITLE}
            disabled={studio.readOnly}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="mb-field">
          <label className="mb-label" htmlFor={`short-hook-${id}`}>
            {t("On screen in the first seconds")}
          </label>
          <input
            id={`short-hook-${id}`}
            className="mb-input"
            value={hook}
            maxLength={MAX_HOOK}
            disabled={studio.readOnly}
            onChange={(e) => setHook(e.target.value)}
          />
        </div>
        {error ? (
          <p role="alert" className="mb-3 text-sm text-err">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="mb-btn"
            disabled={studio.readOnly || busy || !title.trim()}
            onClick={() => void make()}
          >
            {busy ? t("Starting...") : made ? t("Make another") : t("Make this Short")}
          </button>
          <button
            type="button"
            className="mb-btn !bg-transparent"
            onClick={() => onOpenScene(moment.first_scene_id)}
          >
            {t("Watch this part")}
          </button>
        </div>
      </div>
    </li>
  );
};

/** The parts of a long episode that work alone, and the upright episodes made from them. */
export const ShortsSection: React.FC<{
  studio: Studio;
  publishing: PublishingResponse;
  onMake: Publishing["makeShort"];
  onOpenScene: (sceneId: string) => void;
}> = ({ studio, publishing, onMake, onOpenScene }) => {
  const { moments, shorts } = publishing;
  const job = studio.activeJobs.find((j) => j.stage === "short_moments");
  return (
    <Step
      id="shorts"
      title={t("Shorts")}
      hint={t(
        "Parts that make sense without the rest. The scenes are laid out again for an upright screen, with the same voice, so nothing is cut off."
      )}
      progress={job?.progressPct}
      error={studio.failureOf("short_moments")}
      action={
        <>
          <button
            type="button"
            className="mb-btn mb-btn-lg"
            disabled={studio.readOnly || Boolean(job)}
            onClick={() => void studio.run("short_moments")}
          >
            {job ? (
              t("Looking through the episode...")
            ) : (
              <>
                {moments.length > 0 ? t("Look for others") : t("Find the best parts")}
                <Cost price={studio.prices?.short_moments} />
              </>
            )}
          </button>
          <LevelPicker studio={studio} work="publishing" disabled={Boolean(job)} />
        </>
      }
    >
      {shorts.length > 0 ? (
        <section aria-label={t("Your Shorts")} className="mb-8">
          <h3 className="mb-3 text-[15px] font-bold">{t("Your Shorts")}</h3>
          <ul className="grid gap-2">
            {shorts.map((short) => (
              <li key={short.id}>
                <button
                  type="button"
                  className="mb-hook w-full text-left"
                  disabled={isMaking(short)}
                  onClick={() => void studio.openVideo(short.id)}
                >
                  <span className="min-w-0 flex-1">{short.title}</span>
                  <span
                    role="status"
                    className="shrink-0 font-sans text-sm font-normal tracking-normal text-ink-secondary"
                  >
                    {isMaking(short)
                      ? t("Laying it out...")
                      : hasFailed(short)
                        ? t("It failed. Make it again")
                        : short.published_url
                          ? t("Published")
                          : short.current_stage === "exported"
                            ? t("Exported")
                            : t("Open")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {moments.length > 0 ? (
        <ul className="border-b border-line">
          {moments.map((moment) => (
            <MomentCard
              key={`${moment.first_scene_id}-${moment.last_scene_id}-${moment.title}`}
              studio={studio}
              moment={moment}
              made={shorts.find((short) => short.title === moment.title && !hasFailed(short))}
              onMake={onMake}
              onOpenScene={onOpenScene}
            />
          ))}
        </ul>
      ) : null}
    </Step>
  );
};
