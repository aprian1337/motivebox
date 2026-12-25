import React, { useEffect, useState } from "react";
import { ArrowsClockwise, FilmStrip, MagicWand, VideoCamera } from "@phosphor-icons/react";
import { shotsOf, templateUsesArt } from "@motivebox/compositions";
import type { FootageCredit, Price } from "../../lib/api.js";
import { MAX_CHAPTER_TITLE } from "../../lib/chapters.js";
import { LIBRARIES } from "../../lib/footage.js";
import { Cost } from "../billing/Cost.js";
import { placeShot, removeShot } from "../../lib/sceneEdits.js";
import { ShotStrip } from "./ShotStrip.js";
import type {
  BackgroundClip,
  CameraMotion,
  CharacterPosition,
  SceneSpec,
  SceneTemplate,
  TransitionKind,
} from "@motivebox/contracts";

const TEMPLATES: Record<SceneTemplate, string> = {
  hook_title_card: "Opening title",
  character_explain: "Host explains",
  split_compare: "Compare two",
  kinetic_stat_callout: "Big number",
  illustrated_pan: "Illustration",
  outro_cta: "Closing card",
  motion_canvas: "Full animation",
};

const CAMERAS: Record<CameraMotion, string> = {
  static: "Static",
  slow_push_in: "Slow push in",
  slow_pull_out: "Slow pull out",
  pan_left: "Pan left",
  pan_right: "Pan right",
};

const TRANSITIONS: Record<TransitionKind, string> = {
  cut: "Cut",
  crossfade: "Crossfade",
  soft_wipe_left: "Wipe left",
  soft_wipe_up: "Wipe up",
};

const POSITIONS: Record<CharacterPosition, string> = {
  bottom_center: "Bottom center",
  bottom_left: "Bottom left",
  bottom_right: "Bottom right",
  center_stage: "Center stage",
};

export interface Host {
  id: string;
  name: string;
  /** Asset id per expression. */
  sprites: Record<string, string>;
}

/** Accepts any typing and applies a valid length on Enter or when the field loses focus. */
const LengthInput: React.FC<{
  valueMs: number;
  onCommit: (ms: number) => void;
}> = ({ valueMs, onCommit }) => {
  const shown = String(Number((valueMs / 1000).toFixed(2)));
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown]);
  const commit = () => {
    const seconds = Number(draft.replace(",", "."));
    if (!draft.trim() || !Number.isFinite(seconds)) {
      setDraft(shown);
      return;
    }
    const ms = Math.round(Math.min(30, Math.max(0.5, seconds)) * 1000);
    setDraft(String(ms / 1000));
    if (draft !== shown) onCommit(ms);
  };
  return (
    <input
      id="scene-length"
      type="text"
      inputMode="decimal"
      className="mb-input"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
};

interface PickProps<T extends string> {
  id: string;
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}

function Pick<T extends string>({ id, label, value, options, onChange }: PickProps<T>) {
  return (
    <div className="mb-field min-w-0">
      <label className="mb-label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="mb-select"
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {(Object.entries(options) as Array<[T, string]>).map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

export const SceneSettings: React.FC<{
  scene: SceneSpec;
  number: number;
  /** Whether this episode is long enough for chapters. */
  chapters: boolean;
  host: Host | undefined;
  drawing: boolean;
  canDraw: boolean;
  price?: Price;
  drawError: string | null;
  onChange: (patch: Partial<SceneSpec>) => void;
  onDraw: () => void;
  filming: boolean;
  upright: boolean;
  clipPrice?: Price;
  clipError: string | null;
  onFilm: () => void;
  /** Where the footage behind the scene comes from. */
  credit?: FootageCredit;
  onFindFootage: () => void;
  onOpenDrawing: () => void;
  assetUrls: Record<string, string>;
  readOnly: boolean;
  /** The shot that is being changed. */
  shot: number;
  onSelectShot: (shot: number) => void;
}> = ({
  scene,
  number,
  chapters,
  host,
  drawing,
  canDraw,
  price,
  drawError,
  onChange,
  onDraw,
  filming,
  upright,
  clipPrice,
  clipError,
  onFilm,
  credit,
  onFindFootage,
  onOpenDrawing,
  assetUrls,
  readOnly,
  shot,
  onSelectShot,
}) => {
  const clip = scene.background_clip;
  const shots = shotsOf(scene);
  const open: BackgroundClip | undefined = shots[shot];
  // The latest start that still fills the time of the shot without a repeat.
  const lastStart =
    open && !open.still
      ? Math.max(0, open.duration_ms - Math.round(scene.duration_ms / shots.length))
      : 0;
  const usesArt = templateUsesArt(scene.template);
  const layer = scene.character_layer;
  const overlay = (patch: Partial<NonNullable<SceneSpec["overlay"]>>) =>
    onChange({ overlay: { ...scene.overlay, ...patch } });

  const showHost = (show: boolean) => {
    if (!show || !host) {
      onChange({ character_layer: null });
      return;
    }
    const expression = "explaining" in host.sprites ? "explaining" : Object.keys(host.sprites)[0];
    onChange({
      character_layer: {
        character_id: host.id,
        sprite_asset_id: host.sprites[expression],
        expression,
        position: "bottom_center",
      },
    });
  };

  return (
    <div>
      <h2 className="ed-title">Scene {number}</h2>

      {scene.custom ? (
        <div className="mb-field">
          <p className="mb-3 text-sm leading-relaxed text-ink-secondary">
            This scene has a drawing of its own. Its layout, headline and footage wait behind it.
          </p>
          <button type="button" className="mb-btn w-full" onClick={onOpenDrawing}>
            <MagicWand size={16} aria-hidden="true" />
            Change the drawing
          </button>
          <button
            type="button"
            className="mb-text-btn mt-1"
            disabled={readOnly}
            onClick={() => onChange({ custom: undefined })}
          >
            Back to the layout
          </button>
        </div>
      ) : (
        <>
          <Pick
            id="scene-template"
            label="Layout"
            value={scene.template}
            options={TEMPLATES}
            onChange={(template) => onChange({ template })}
          />
          <button type="button" className="mb-btn mb-field w-full" onClick={onOpenDrawing}>
            <MagicWand size={16} aria-hidden="true" />
            Draw a scene of its own
          </button>
          <div className="mb-field">
            <label className="mb-label" htmlFor="scene-headline">
              Headline
            </label>
            <textarea
              id="scene-headline"
              className="mb-textarea !min-h-16"
              rows={2}
              value={scene.overlay?.headline ?? ""}
              onChange={(e) => overlay({ headline: e.target.value.replace(/\n/g, " ") || null })}
            />
          </div>
          {scene.template === "kinetic_stat_callout" || scene.overlay?.stat_value ? (
            <div className="mb-field">
              <label className="mb-label" htmlFor="scene-stat">
                Number
              </label>
              <input
                id="scene-stat"
                className="mb-input"
                placeholder="48 hours"
                value={scene.overlay?.stat_value ?? ""}
                onChange={(e) => overlay({ stat_value: e.target.value || null })}
              />
            </div>
          ) : null}

          <div className="mb-field">
            <div className="mb-label">
              <span>Footage</span>
              {credit ? (
                <a
                  href={credit.page_url}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate hover:text-ink hover:underline"
                >
                  {credit.author}, {LIBRARIES[credit.source].name}
                </a>
              ) : null}
            </div>
            {clip?.filmed ? (
              <div className="mb-3">
                <ShotStrip
                  scene={scene}
                  assetUrls={assetUrls}
                  selected={shot}
                  readOnly={readOnly}
                  onSelect={(next) => {
                    onSelectShot(next);
                    if (next === shots.length) onFindFootage();
                  }}
                />
              </div>
            ) : null}
            <button type="button" className="mb-btn w-full" onClick={onFindFootage}>
              <VideoCamera size={16} aria-hidden="true" />
              {!clip?.filmed
                ? "Use a clip or photo"
                : open
                  ? "Replace this shot"
                  : "Choose the new shot"}
            </button>
            {open?.filmed && lastStart > 0 ? (
              <div className="mt-3">
                <label className="mb-label" htmlFor="clip-start">
                  <span>Starts at</span>
                  <span className="mb-mono">{((open.start_ms ?? 0) / 1000).toFixed(1)} s</span>
                </label>
                <input
                  id="clip-start"
                  type="range"
                  min={0}
                  max={lastStart}
                  step={100}
                  value={Math.min(open.start_ms ?? 0, lastStart)}
                  onChange={(e) =>
                    onChange(placeShot(scene, shot, { ...open, start_ms: Number(e.target.value) }))
                  }
                />
              </div>
            ) : null}
            {open?.filmed ? (
              <button
                type="button"
                className="mb-text-btn mt-1"
                onClick={() => {
                  onSelectShot(Math.max(0, shot - 1));
                  onChange(removeShot(scene, shot));
                }}
              >
                {shots.length === 1 && scene.motion_elements?.length
                  ? "Use the drawing instead"
                  : `Remove this ${open.still ? "photo" : "clip"}`}
              </button>
            ) : null}
          </div>

          {upright && !scene.custom && (clip || scene.background_asset_id) ? (
            <label className="mb-check">
              <input
                type="checkbox"
                checked={Boolean(scene.framed)}
                onChange={(e) => onChange({ framed: e.target.checked || undefined })}
              />
              Show the whole picture
            </label>
          ) : null}

          {usesArt && !clip?.filmed ? (
            <div className="mb-field">
              <label className="mb-label" htmlFor="scene-prompt">
                What to show
              </label>
              <textarea
                id="scene-prompt"
                className="mb-textarea"
                value={scene.visual_prompt}
                onChange={(e) => onChange({ visual_prompt: e.target.value })}
              />
              <button
                type="button"
                className="mb-btn mt-2 w-full"
                disabled={!canDraw || !scene.visual_prompt.trim() || drawing}
                onClick={onDraw}
              >
                <ArrowsClockwise
                  size={16}
                  className={drawing ? "animate-spin" : ""}
                  aria-hidden="true"
                />
                {drawing ? "Drawing..." : scene.motion_elements?.length ? "Draw again" : "Draw it"}
                {drawing ? null : <Cost price={price} />}
              </button>
              <button
                type="button"
                className="mb-btn mt-2 w-full"
                disabled={!canDraw || !scene.visual_prompt.trim() || filming}
                onClick={onFilm}
              >
                <FilmStrip size={16} aria-hidden="true" />
                {filming
                  ? "Making the clip..."
                  : scene.background_clip
                    ? "New AI clip"
                    : "Make a clip with AI"}
                {filming ? null : <Cost price={clipPrice} />}
              </button>
              {filming ? (
                <p role="status" className="mt-2 text-sm text-ink-secondary">
                  This takes a few minutes. You can keep working.
                </p>
              ) : scene.background_clip ? (
                <button
                  type="button"
                  className="mb-text-btn mt-1"
                  onClick={() => onChange({ background_clip: undefined })}
                >
                  {scene.motion_elements?.length ? "Use the drawing instead" : "Remove the clip"}
                </button>
              ) : null}
              {(drawError ?? clipError) ? (
                <p role="alert" className="mt-2 text-sm text-err">
                  {drawError ?? clipError}
                </p>
              ) : null}
            </div>
          ) : null}

          {host || layer ? (
            <div className="mb-field">
              <label className="mb-check">
                <input
                  type="checkbox"
                  checked={Boolean(layer)}
                  onChange={(e) => showHost(e.target.checked)}
                />
                Show {host?.name ?? "the host"}
              </label>
              {layer && host ? (
                <div className="mt-2 grid grid-cols-2 gap-3 [&>*]:!mb-0">
                  <Pick
                    id="host-expression"
                    label="Expression"
                    value={layer.expression}
                    options={Object.fromEntries(
                      Object.keys(host.sprites).map((name) => [
                        name,
                        name.charAt(0).toUpperCase() + name.slice(1),
                      ])
                    )}
                    onChange={(expression) =>
                      onChange({
                        character_layer: {
                          ...layer,
                          expression,
                          sprite_asset_id: host.sprites[expression] ?? layer.sprite_asset_id,
                        },
                      })
                    }
                  />
                  <Pick
                    id="host-position"
                    label="Position"
                    value={layer.position}
                    options={POSITIONS}
                    onChange={(position) => onChange({ character_layer: { ...layer, position } })}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      <div className="grid grid-cols-2 gap-x-3">
        {scene.custom ? null : (
          <Pick
            id="scene-camera"
            label="Camera"
            value={scene.camera_motion}
            options={CAMERAS}
            onChange={(camera_motion) => onChange({ camera_motion })}
          />
        )}
        <Pick
          id="scene-transition"
          label="Goes out with"
          value={scene.transition_out}
          options={TRANSITIONS}
          onChange={(transition_out) => onChange({ transition_out })}
        />
        <div className="mb-field">
          <label className="mb-label" htmlFor="scene-length">
            Length in seconds
          </label>
          <LengthInput
            key={scene.scene_id}
            valueMs={scene.duration_ms}
            onCommit={(duration_ms) => onChange({ duration_ms })}
          />
        </div>
        {scene.custom ? null : (
          <div className="mb-field">
            <label className="mb-label" htmlFor="scene-badge">
              Small label
            </label>
            <input
              id="scene-badge"
              className="mb-input"
              value={scene.overlay?.badge ?? ""}
              onChange={(e) => overlay({ badge: e.target.value || null })}
            />
          </div>
        )}
      </div>
      {chapters ? (
        <div className="mb-field">
          <label className="mb-label" htmlFor="scene-chapter">
            Chapter that starts here
          </label>
          <input
            id="scene-chapter"
            className="mb-input"
            value={scene.chapter ?? ""}
            maxLength={MAX_CHAPTER_TITLE}
            placeholder="No new chapter"
            onChange={(e) => onChange({ chapter: e.target.value.trimStart() || undefined })}
          />
        </div>
      ) : null}
      <label className="mb-check">
        <input
          type="checkbox"
          checked={Boolean(scene.hide_captions)}
          onChange={(e) => onChange({ hide_captions: e.target.checked })}
        />
        Hide captions here
      </label>
    </div>
  );
};
