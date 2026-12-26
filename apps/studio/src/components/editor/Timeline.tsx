import React, { useDeferredValue, useEffect, useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  MagicWand,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Pause,
  Play,
  Plus,
  Scissors,
  Trash,
} from "@phosphor-icons/react";
import type { SceneDocumentV1, SceneSpec, WordCue } from "@motivebox/contracts";
import { formatTimecode } from "../../lib/api.js";
import { chaptersOf, clockText } from "../../lib/chapters.js";
import {
  MAX_SCENES,
  MIN_SCENE_MS,
  addScene,
  deleteScene,
  duplicateScene,
  fitToNarration,
  moveCut,
  moveScene,
  narrationDrift,
  splitOffset,
  splitScene,
  totalMs,
  type SceneEdit,
} from "../../lib/sceneEdits.js";
import { usePlayerFrame, usePlaying } from "../../lib/usePlayer.js";
import { useWaveform } from "../../lib/useWaveform.js";
import { ChapterMenu } from "./ChapterMenu.js";
import { soundName } from "../../lib/sounds.js";
import { SceneThumb } from "./SceneThumb.js";
import { TRANSITIONS } from "./SceneSettings.js";
import { t, tx } from "../../lib/i18n.js";

const ZOOM_STEPS = [0, 40, 70, 110, 170];
const DEFAULT_ZOOM = 3;
const RULER_INTERVALS = [1, 2, 5, 10, 20, 30, 60];

const Clock: React.FC<{ player: PlayerRef | null; fps: number; total: number }> = ({
  player,
  fps,
  total,
}) => (
  <span className="mb-mono text-[13px] whitespace-nowrap text-ink-secondary">
    <span className="text-ink">
      {formatTimecode((usePlayerFrame(player) / fps) * 1000).slice(0, -1)}
    </span>{" "}
    / {formatTimecode(total).slice(0, -3)}
  </span>
);

/** Scrubs by pointer or arrow keys, and tells assistive technology where the playhead is. */
const Ruler: React.FC<{
  player: PlayerRef | null;
  fps: number;
  total: number;
  scale: number;
  onSeek: (ms: number) => void;
  children: React.ReactNode;
}> = ({ player, fps, total, scale, onSeek, children }) => {
  const ms = (usePlayerFrame(player) / fps) * 1000;
  const scrub = (e: React.PointerEvent) =>
    onSeek(((e.clientX - e.currentTarget.getBoundingClientRect().left) / scale) * 1000);
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={t("Playhead")}
      aria-valuemin={0}
      aria-valuemax={Math.round(total)}
      aria-valuenow={Math.round(ms)}
      aria-valuetext={formatTimecode(ms)}
      className="tl-ruler"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        scrub(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e);
      }}
      onKeyDown={(e) => {
        const step = { ArrowRight: 500, ArrowLeft: -500 }[e.key];
        if (!step) return;
        e.preventDefault();
        onSeek(ms + step);
      }}
    >
      {children}
    </div>
  );
};

/** The playhead. While the video plays it also keeps itself in view. */
const Needle: React.FC<{
  player: PlayerRef | null;
  fps: number;
  scale: number;
  playing: boolean;
  scroller: React.RefObject<HTMLDivElement | null>;
}> = ({ player, fps, scale, playing, scroller }) => {
  const x = (usePlayerFrame(player) / fps) * scale;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 80) {
      el.scrollTo({ left: x - 60, behavior: "smooth" });
    }
  }, [playing, scroller, x]);
  return <div className="tl-needle" style={{ transform: `translateX(${x}px)` }} />;
};

/** The recording with its words. There can be thousands, so it is only drawn again when they change. */
const Voice: React.FC<{
  peaks: number[] | null;
  durationMs: number;
  words: WordCue[];
  total: number;
  scale: number;
}> = React.memo(({ peaks, durationMs, words, total, scale }) => {
  const px = (ms: number) => (ms / 1000) * scale;
  return (
    <div className="tl-voice" aria-hidden="true">
      {peaks && durationMs ? (
        <svg width={px(durationMs)} viewBox={`0 -12 ${peaks.length} 24`} preserveAspectRatio="none">
          <path
            d={peaks
              .map((peak, i) => {
                const h = Math.max(1, peak * 11.5).toFixed(1);
                return `M${i + 0.5} -${h}V${h}`;
              })
              .join("")}
            stroke="currentColor"
            strokeWidth={0.55}
          />
        </svg>
      ) : null}
      {words.map((cue, i) => {
        const room = (words[i + 1]?.start_ms ?? total) - cue.start_ms;
        return px(room) >= 18 ? (
          <span
            key={`${cue.start_ms}-${i}`}
            style={{ left: px(cue.start_ms) + 3, width: px(room) - 3 }}
          >
            {cue.word}
          </span>
        ) : null;
      })}
    </div>
  );
});
Voice.displayName = "Voice";

export interface TimelineProps {
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  player: PlayerRef | null;
  selectedIndex: number;
  narration: { asset_id: string; url: string; duration_ms: number } | null;
  /** While a proposed edit is previewed, the timeline only plays. */
  locked: boolean;
  onSelect: (scene: SceneSpec) => void;
  onEdit: (edit: SceneEdit) => void;
  onChange: (document: SceneDocumentV1) => void;
  onSeek: (ms: number) => void;
  /** Where the AI made the edit, a change is asked for in words. Absent when it cannot be reached. */
  onAsk?: (scene: SceneSpec) => void;
}

/** How a scene takes over from the one before it. */
const entranceOf = (before: SceneSpec, scene: SceneSpec): string =>
  scene.custom?.code && /\bbefore\s*\(/.test(scene.custom.code)
    ? t("A change of scene of its own")
    : TRANSITIONS[before.transition_out];

/** What is heard and how scenes meet, drawn from the edit. A press goes to that moment. */
const Marks: React.FC<{
  scenes: SceneSpec[];
  px: (ms: number) => number;
  onSeek: (ms: number) => void;
}> = ({ scenes, px, onSeek }) => (
  <div className="tl-marks">
    {scenes.map((scene, i) => (
      <React.Fragment key={scene.scene_id}>
        {scene.silence ? (
          <i
            title={t("Silence")}
            style={{
              left: px(scene.start_ms + scene.silence.at_ms),
              width: px(scene.silence.for_ms),
            }}
          />
        ) : null}
        {i > 0 && (scene.custom || scenes[i - 1].transition_out !== "cut") ? (
          <button
            type="button"
            data-kind="entrance"
            title={entranceOf(scenes[i - 1], scene)}
            aria-label={entranceOf(scenes[i - 1], scene)}
            style={{ left: px(scene.start_ms) }}
            onClick={() => onSeek(scene.start_ms - 300)}
          />
        ) : null}
        {(scene.sounds ?? []).map(({ sound, at_ms = 0 }, j) => (
          <button
            key={j}
            type="button"
            title={soundName(sound)}
            aria-label={soundName(sound)}
            style={{ left: px(scene.start_ms + at_ms) }}
            onClick={() => onSeek(scene.start_ms + at_ms - 200)}
          />
        ))}
      </React.Fragment>
    ))}
  </div>
);

export const Timeline: React.FC<TimelineProps> = ({
  document: savedDocument,
  assetUrls,
  player,
  selectedIndex,
  narration,
  locked,
  onSelect,
  onEdit,
  onChange,
  onSeek,
  onAsk,
}) => {
  const [drag, setDrag] = useState<{ index: number; fromX: number; deltaMs: number } | null>(null);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const playing = usePlaying(player);
  const peaks = useWaveform(narration?.asset_id, narration?.url);

  const document = drag ? moveCut(savedDocument, drag.index, drag.deltaMs) : savedDocument;
  const pictured = useDeferredValue(document);
  const { scenes, canvas, captions, style_tokens: style } = document;
  const total = totalMs(document);
  // A copied example keeps its pauses until there is a voice to compare with.
  const drift = narration ? narrationDrift(document, narration.duration_ms) : 0;
  const selected = scenes[selectedIndex];
  const full = scenes.length >= MAX_SCENES;
  // The AI timed every scene to the words, so its edit is shown here and not taken apart.
  const edited = Boolean(document.world?.code);
  const titled = chaptersOf(document);
  const chapters =
    titled.length > 0 && titled[0].startMs > 0
      ? [{ title: t("Opening"), sceneId: scenes[0].scene_id, startMs: 0 }, ...titled]
      : titled;
  const open = (sceneId: string) => {
    const scene = scenes.find((s) => s.scene_id === sceneId);
    if (scene) onSelect(scene);
  };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth - 40));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Pixels per second: at least enough to fill the row.
  const fit = width / (total / 1000);
  const scale = Math.max(fit, ZOOM_STEPS[zoom]);
  const px = (ms: number) => (ms / 1000) * scale;
  const interval = RULER_INTERVALS.find((s) => s * scale >= 80) ?? 120;
  const thumbWidth = (72 * canvas.width) / canvas.height;

  const playheadMs = () => ((player?.getCurrentFrame() ?? 0) / canvas.fps) * 1000;

  const tools = [
    { label: t("Add scene"), icon: Plus, off: full, run: () => onEdit(addScene(document)) },
    {
      label: t("Split scene at the playhead"),
      icon: Scissors,
      off: full || selected.duration_ms < 2 * MIN_SCENE_MS,
      run: () => onEdit(splitScene(document, selectedIndex, splitOffset(selected, playheadMs()))),
    },
    {
      label: t("Duplicate scene"),
      icon: Copy,
      off: full,
      run: () => onEdit(duplicateScene(document, selectedIndex)),
    },
    {
      label: t("Move scene earlier"),
      icon: ArrowLeft,
      off: selectedIndex === 0,
      run: () => onEdit(moveScene(document, selectedIndex, -1)),
    },
    {
      label: t("Move scene later"),
      icon: ArrowRight,
      off: selectedIndex === scenes.length - 1,
      run: () => onEdit(moveScene(document, selectedIndex, 1)),
    },
    {
      label: t("Delete scene"),
      icon: Trash,
      off: scenes.length === 1,
      run: () => onEdit(deleteScene(document, selectedIndex)),
    },
  ];

  return (
    <section className="tl" aria-label={t("Timeline")}>
      <div className="tl-bar">
        <div
          role="toolbar"
          aria-label={t("Selected scene")}
          className="flex min-w-0 overflow-x-auto"
        >
          {edited && onAsk ? (
            <button
              type="button"
              className="mb-btn"
              disabled={locked}
              aria-label={t("Ask for a change here")}
              onClick={() => onAsk(selected)}
            >
              <MagicWand size={16} aria-hidden="true" />
              <span className="max-sm:hidden">{t("Ask for a change here")}</span>
            </button>
          ) : null}
          {(edited ? [] : tools).map(({ label, icon: Icon, off, run }) => (
            <button
              key={label}
              type="button"
              className="mb-icon-btn"
              aria-label={label}
              title={label}
              disabled={off || locked}
              onClick={run}
            >
              <Icon size={18} aria-hidden="true" />
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            className="tl-play"
            aria-label={playing ? t("Pause") : t("Play")}
            onClick={() => player?.toggle()}
          >
            {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
          </button>
          <Clock player={player} fps={canvas.fps} total={total} />
          {chapters.length > 0 ? (
            <ChapterMenu
              chapters={chapters}
              player={player}
              fps={canvas.fps}
              onPick={(chapter) => {
                open(chapter.sceneId);
                scroller.current?.scrollTo({ left: px(chapter.startMs) - 40, behavior: "smooth" });
              }}
            />
          ) : null}
        </div>

        <div className="flex items-center justify-end">
          <button
            type="button"
            className="mb-icon-btn"
            aria-label={t("Zoom out")}
            disabled={ZOOM_STEPS[zoom] <= fit}
            onClick={() => setZoom((z) => Math.max(0, z - 1))}
          >
            <MagnifyingGlassMinus size={18} />
          </button>
          <button
            type="button"
            className="mb-icon-btn"
            aria-label={t("Zoom in")}
            disabled={zoom === ZOOM_STEPS.length - 1}
            onClick={() =>
              setZoom((z) => {
                const next = ZOOM_STEPS.findIndex((step, i) => i > z && step > fit);
                return next === -1 ? ZOOM_STEPS.length - 1 : next;
              })
            }
          >
            <MagnifyingGlassPlus size={18} />
          </button>
        </div>
      </div>

      {drift !== 0 && !edited ? (
        <div className="flex flex-wrap items-center gap-x-3 px-5 pb-2 text-sm text-warn">
          <span>
            {tx("The scenes run {toFixed}s {v} than the narration.", {
              toFixed: (Math.abs(drift) / 1000).toFixed(1),
              v: drift > 0 ? t("longer") : t("shorter"),
            })}
          </span>
          <button
            type="button"
            className="mb-text-btn"
            disabled={locked}
            onClick={() => onChange(fitToNarration(document, drift))}
          >
            {t("Match them")}
          </button>
        </div>
      ) : null}

      <div ref={scroller} className="tl-scroll">
        <div className="tl-track" style={{ width: px(total) }}>
          <Ruler player={player} fps={canvas.fps} total={total} scale={scale} onSeek={onSeek}>
            {Array.from({ length: Math.ceil(total / 1000 / interval) }, (_, i) => (
              <span key={i} style={{ left: px(i * interval * 1000) }}>
                {total > 100_000 ? clockText(i * interval * 1000) : `${i * interval}s`}
              </span>
            ))}
          </Ruler>

          {chapters.length > 0 ? (
            <div className="tl-chapters">
              {chapters.map(({ title, sceneId, startMs }, i) => (
                <button
                  key={sceneId}
                  type="button"
                  style={{
                    left: px(startMs) + 1,
                    width: px((chapters[i + 1]?.startMs ?? total) - startMs) - 2,
                  }}
                  onClick={() => open(sceneId)}
                >
                  <span>{title}</span>
                </button>
              ))}
            </div>
          ) : null}

          <div className="tl-scenes">
            {scenes.map((scene, i) => (
              <button
                key={scene.scene_id}
                type="button"
                className="tl-scene"
                data-selected={i === selectedIndex}
                aria-pressed={i === selectedIndex}
                style={{
                  left: px(scene.start_ms) + 1,
                  width: Math.max(6, px(scene.duration_ms) - 2),
                  background: style.surface_color,
                  color: style.text_primary,
                }}
                onClick={() => onSelect(scene)}
              >
                <span style={{ width: thumbWidth }}>
                  <SceneThumb
                    document={pictured}
                    scene={pictured.scenes.find((s) => s.scene_id === scene.scene_id) ?? scene}
                    assetUrls={assetUrls}
                  />
                </span>
                <span className="line-clamp-2 min-w-0 pr-3">
                  <span className="sr-only">{tx("Scene {v}: ", { v: i + 1 })}</span>
                  {scene.overlay?.headline || scene.narration_segment}
                </span>
              </button>
            ))}
            {locked || edited
              ? null
              : scenes.slice(1).map((scene, i) => (
                  <div
                    key={scene.scene_id}
                    role="slider"
                    tabIndex={0}
                    aria-label={t("Cut between scenes {v} and {v2}", { v: i + 1, v2: i + 2 })}
                    aria-valuemin={0}
                    aria-valuemax={Math.round(total)}
                    aria-valuenow={Math.round(scene.start_ms)}
                    aria-valuetext={formatTimecode(scene.start_ms)}
                    title={t("Drag to move the cut")}
                    className="tl-handle"
                    data-dragging={drag?.index === i}
                    style={{ left: px(scene.start_ms) }}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDrag({ index: i, fromX: e.clientX, deltaMs: 0 });
                    }}
                    onPointerMove={(e) => {
                      if (!drag) return;
                      setDrag({ ...drag, deltaMs: ((e.clientX - drag.fromX) / scale) * 1000 });
                    }}
                    onPointerUp={() => {
                      if (drag?.deltaMs) onChange(document);
                      setDrag(null);
                    }}
                    onPointerCancel={() => setDrag(null)}
                    onKeyDown={(e) => {
                      const step = { ArrowRight: 100, ArrowLeft: -100 }[e.key];
                      if (!step) return;
                      e.preventDefault();
                      onChange(moveCut(document, i, step));
                    }}
                  />
                ))}
          </div>

          {scenes.some((scene) => scene.custom || scene.sounds?.length) ? (
            <Marks scenes={scenes} px={px} onSeek={onSeek} />
          ) : null}

          <Voice
            peaks={peaks}
            durationMs={narration?.duration_ms ?? 0}
            words={captions.words}
            total={total}
            scale={scale}
          />

          <Needle
            player={player}
            fps={canvas.fps}
            scale={scale}
            playing={playing}
            scroller={scroller}
          />
        </div>
      </div>
    </section>
  );
};
