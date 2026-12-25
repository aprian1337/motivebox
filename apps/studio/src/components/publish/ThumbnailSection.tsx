import React, { useMemo, useState } from "react";
import { Thumbnail } from "@remotion/player";
import { DownloadSimple } from "@phosphor-icons/react";
import {
  ThumbnailComposition,
  calculateDurationInFrames,
  type ThumbnailDesign,
} from "@motivebox/compositions";
import type { SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import type { PublishingResponse } from "../../lib/api.js";
import { clockText } from "../../lib/chapters.js";
import { totalMs } from "../../lib/sceneEdits.js";
import type { Studio } from "../../lib/useStudio.js";
import { SceneThumb, sceneAlone } from "../editor/SceneThumb.js";
import { ErrorBoundary } from "../ErrorBoundary.js";
import { Step } from "../Step.js";
import { t } from "../../lib/i18n.js";

const MAX_SCENES = 24;
const MAX_TEXT = 60;

/** What fills the frame of a scene, so that the same picture is offered once. */
const pictureOf = (scene: SceneSpec) =>
  scene.custom?.code ??
  scene.background_clip?.asset_id ??
  scene.background_asset_id ??
  (scene.motion_elements?.length ? JSON.stringify(scene.motion_elements) : null) ??
  scene.character_layer?.sprite_asset_id ??
  null;

/** Scenes with something to look at, spread over the episode. */
function scenesToOffer({ scenes }: SceneDocumentV1, chosen?: string): SceneSpec[] {
  const seen = new Set<string>();
  const found = scenes.filter((scene) => {
    const picture = pictureOf(scene);
    if (!picture || seen.has(picture)) return false;
    seen.add(picture);
    return true;
  });
  const list = found.length > 0 ? found : scenes;
  const step = Math.max(1, list.length / MAX_SCENES);
  const spread = new Set(
    Array.from({ length: Math.min(MAX_SCENES, list.length) }, (_, i) => list[Math.floor(i * step)])
  );
  return scenes.filter((scene) => spread.has(scene) || scene.scene_id === chosen);
}

const momentIn = (scene: SceneSpec) =>
  Math.min(Math.round(scene.duration_ms * 0.6), scene.duration_ms - 1);

/** A thumbnail as it will be drawn, at any size. */
const Preview: React.FC<{
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  design: ThumbnailDesign;
}> = ({ document, assetUrls, design }) => {
  const { width, height, fps } = document.canvas;
  const scene = document.scenes.find((s) => s.scene_id === design.scene_id) ?? document.scenes[0];
  const alone = useMemo(() => sceneAlone(document, scene), [document, scene]);
  const frames = calculateDurationInFrames(alone);
  return (
    <div
      className="overflow-hidden"
      style={{
        aspectRatio: `${width} / ${height}`,
        background: document.style_tokens.surface_color,
      }}
    >
      <ErrorBoundary fallback={null} resetKey={`${design.scene_id}${design.at_ms}`}>
        <Thumbnail
          component={ThumbnailComposition}
          inputProps={{ document: alone, assetUrls, design }}
          frameToDisplay={Math.min(frames - 1, Math.round((design.at_ms / 1000) * fps))}
          durationInFrames={frames}
          fps={fps}
          compositionWidth={width}
          compositionHeight={height}
          style={{ width: "100%", display: "block" }}
        />
      </ErrorBoundary>
    </div>
  );
};

const LAYOUTS: Record<"wide" | "upright", Array<[ThumbnailDesign["layout"], string]>> = {
  wide: [
    ["left", t("Left")],
    ["right", t("Right")],
    ["bottom", t("Bottom")],
    ["bare", t("No words")],
  ],
  upright: [
    ["left", t("Top")],
    ["bottom", t("Middle")],
    ["bare", t("No words")],
  ],
};

/** The picture people see before they click, made from a frame of the episode. */
export const ThumbnailSection: React.FC<{ studio: Studio; publishing: PublishingResponse }> = ({
  studio,
  publishing,
}) => {
  const { assetUrls, demo, readOnly } = studio;
  const { document } = studio.history;
  const { kit, thumbnail: made } = publishing;
  const upright = document.canvas.height > document.canvas.width;
  const [draft, setDraft] = useState<ThumbnailDesign | null>(null);

  const design = useMemo<ThumbnailDesign>(() => {
    const exists = (id?: string) => document.scenes.some((s) => s.scene_id === id);
    if (draft && exists(draft.scene_id)) return draft;
    if (made && exists(made.design.scene_id)) return made.design;
    const [scene] = scenesToOffer(document);
    return {
      scene_id: scene.scene_id,
      at_ms: momentIn(scene),
      text: kit?.cover_lines[0] ?? scene.overlay?.headline?.slice(0, MAX_TEXT) ?? "",
      accent_words: "",
      // A drawing or the host stands where the lower words would be.
      layout: upright && scene.background_clip && !scene.character_layer ? "bottom" : "left",
    };
  }, [document, draft, kit, made, upright]);
  const change = (patch: Partial<ThumbnailDesign>) => setDraft({ ...design, ...patch });

  const offered = useMemo(
    () => scenesToOffer(document, design.scene_id),
    [design.scene_id, document]
  );
  const scene = document.scenes.find((s) => s.scene_id === design.scene_id) ?? document.scenes[0];
  const words = design.text.split(/\s+/).filter(Boolean);
  const accent = new Set((design.accent_words ?? "").split(/\s+/).filter(Boolean));
  const toggle = (word: string) => {
    const next = new Set(accent);
    if (!next.delete(word)) next.add(word);
    change({ accent_words: words.filter((w) => next.has(w)).join(" ") });
  };
  const job = studio.activeJobs.find((j) => j.stage === "thumbnail");
  const same =
    made !== null &&
    made !== undefined &&
    (["scene_id", "at_ms", "text", "layout"] as const).every(
      (key) => made.design[key] === design[key]
    ) &&
    (made.design.accent_words ?? "") === (design.accent_words ?? "");
  const title = studio.video?.title ?? kit?.title_options[0]?.text ?? "";
  const preview = <Preview document={document} assetUrls={assetUrls} design={design} />;

  return (
    <Step
      id="thumbnail"
      title={t("Thumbnail")}
      hint={
        upright
          ? t(
              "A cover from any moment of the episode. Motivebox does not send it along with a Short, so add it in the app where you publish."
            )
          : t(
              "A frame of the episode with a few large words. It goes along when you upload to YouTube."
            )
      }
      error={studio.failureOf("thumbnail")}
      action={
        demo ? null : (
          <>
            <button
              type="button"
              className="mb-btn mb-btn-lg"
              disabled={readOnly || Boolean(job) || same}
              onClick={() => void studio.run("thumbnail", { design })}
            >
              {job
                ? t("Making it...")
                : same
                  ? t("Made")
                  : made
                    ? t("Make it again")
                    : t("Make thumbnail")}
            </button>
            {made ? (
              <a href={made.download_url} className="mb-btn mb-btn-lg !bg-transparent">
                <DownloadSimple size={18} aria-hidden="true" />
                {same ? t("Download") : t("Download the last one")}
              </a>
            ) : null}
          </>
        )
      }
    >
      <div className={upright ? "grid gap-6 sm:grid-cols-[240px_minmax(0,1fr)]" : ""}>
        <div>
          <div className={`overflow-hidden rounded-md ${upright ? "max-sm:w-52" : ""}`}>
            {preview}
          </div>
          {upright ? null : (
            <div className="mt-4 flex items-start gap-3" aria-label={t("How it looks in a list")}>
              <div className="relative w-[168px] shrink-0 overflow-hidden rounded-sm">
                {preview}
                <span className="mb-mono absolute right-1 bottom-1 rounded bg-night px-1 text-xs font-medium text-white">
                  {clockText(totalMs(document))}
                </span>
              </div>
              <div className="min-w-0 pt-0.5 text-[15px] leading-snug">
                <p className="line-clamp-2 font-semibold">{title}</p>
                <p className="mt-0.5 truncate text-ink-secondary">
                  {studio.project?.name ?? t("Your channel")}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className={upright ? "" : "mt-7"}>
          <div className="mb-field">
            <label className="mb-label" htmlFor="thumbnail-text">
              {t("Words")}
              <span className="mb-mono">
                {design.text.length}/{MAX_TEXT}
              </span>
            </label>
            <input
              id="thumbnail-text"
              className="mb-input"
              value={design.text}
              maxLength={MAX_TEXT}
              disabled={readOnly || design.layout === "bare"}
              onChange={(e) => change({ text: e.target.value })}
            />
            {kit?.cover_lines.length ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {kit.cover_lines
                  .filter((line) => line !== design.text)
                  .map((line) => (
                    <button
                      key={line}
                      type="button"
                      className="mb-btn"
                      disabled={readOnly}
                      onClick={() =>
                        change({
                          text: line,
                          accent_words: "",
                          ...(design.layout === "bare" ? { layout: "left" as const } : {}),
                        })
                      }
                    >
                      {line}
                    </button>
                  ))}
              </div>
            ) : null}
          </div>
          {words.length > 0 && design.layout !== "bare" ? (
            <div className="mb-field" role="group" aria-label={t("Words in the accent color")}>
              <p className="mb-label">{t("In color")}</p>
              <div className="flex flex-wrap gap-2">
                {[...new Set(words)].map((word) => (
                  <button
                    key={word}
                    type="button"
                    className="mb-btn aria-pressed:!bg-ink aria-pressed:!text-canvas"
                    aria-pressed={accent.has(word)}
                    disabled={readOnly}
                    onClick={() => toggle(word)}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="mb-field">
            <p className="mb-label">{t("Place")}</p>
            <div
              role="group"
              aria-label={t("Place of the words")}
              className="mb-segmented max-w-[440px]"
            >
              {LAYOUTS[upright ? "upright" : "wide"].map(([layout, label]) => (
                <button
                  key={layout}
                  type="button"
                  className="max-sm:!px-2"
                  aria-pressed={design.layout === layout}
                  disabled={readOnly}
                  onClick={() => change({ layout })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mb-label mt-2">{t("Picture")}</p>
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 pb-3">
        {offered.map((option) => (
          <li key={option.scene_id} className={`shrink-0 ${upright ? "w-[76px]" : "w-[132px]"}`}>
            <button
              type="button"
              className="mb-where w-full"
              aria-label={t("Scene at {startms}", { startms: clockText(option.start_ms) })}
              aria-pressed={option.scene_id === design.scene_id}
              disabled={readOnly}
              onClick={() => change({ scene_id: option.scene_id, at_ms: momentIn(option) })}
            >
              <SceneThumb document={document} scene={option} assetUrls={assetUrls} />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 max-w-[440px]">
        <label className="mb-label" htmlFor="thumbnail-moment">
          {t("Moment in the scene")}
          <span className="mb-mono">{(design.at_ms / 1000).toFixed(1)} s</span>
        </label>
        <input
          id="thumbnail-moment"
          type="range"
          min={0}
          max={scene.duration_ms - 1}
          step={100}
          value={design.at_ms}
          disabled={readOnly}
          onChange={(e) => change({ at_ms: Number(e.target.value) })}
        />
      </div>
    </Step>
  );
};
