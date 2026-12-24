import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowDown,
  ArrowUp,
  ArrowsClockwise,
  Copy,
  DownloadSimple,
  Export,
  GitDiff,
  Pause,
  Play,
  Plus,
  Scissors,
  SkipBack,
  Trash,
} from "@phosphor-icons/react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
  templateUsesArt,
} from "@motivebox/compositions";
import {
  validateSceneDocumentV1,
  type CameraMotion,
  type CharacterPosition,
  type SceneDocumentV1,
  type SceneSpec,
  type SceneTemplate,
  type StyleTokens,
  type TransitionKind,
} from "@motivebox/contracts";
import { CaptionsInspectorTab } from "../components/CaptionsInspectorTab.js";
import { CoEditorBar } from "../components/CoEditorBar.js";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { SafeZoneOverlay, type SafeZonePlatform } from "../components/SafeZoneOverlay.js";
import { StyleInspectorTab } from "../components/StyleInspectorTab.js";
import { formatTimecode, studioApi, type CoEditorProposeResponse } from "../lib/api.js";
import { CC0_BGM_TRACKS } from "../lib/audioCatalog.js";
import { proposeLocalCoEditorEdit } from "../lib/localCoEditor.js";
import { STARTER_SPRITES } from "../lib/sampleProject.js";
import type { Studio } from "../lib/useStudio.js";

const TEMPLATE_LABELS: Record<SceneTemplate, string> = {
  hook_title_card: "Opening title",
  character_explain: "Host explains",
  split_compare: "Compare two",
  kinetic_stat_callout: "Big number",
  illustrated_pan: "Illustration",
  outro_cta: "Closing card",
  motion_canvas: "Full animation",
};

const CAMERA_OPTIONS: Array<{ value: CameraMotion; label: string }> = [
  { value: "static", label: "Static" },
  { value: "slow_push_in", label: "Slow push in" },
  { value: "slow_pull_out", label: "Slow pull out" },
  { value: "pan_left", label: "Pan left" },
  { value: "pan_right", label: "Pan right" },
];

const TRANSITION_OPTIONS: Array<{ value: TransitionKind; label: string }> = [
  { value: "cut", label: "Cut" },
  { value: "crossfade", label: "Crossfade" },
  { value: "soft_wipe_left", label: "Wipe left" },
  { value: "soft_wipe_up", label: "Wipe up" },
];

const CHARACTER_POSITION_OPTIONS: Array<{ value: CharacterPosition; label: string }> = [
  { value: "bottom_center", label: "Bottom center" },
  { value: "bottom_left", label: "Bottom left" },
  { value: "bottom_right", label: "Bottom right" },
  { value: "center_stage", label: "Center stage" },
];

const DEMO_HOST = {
  id: "01950100-0000-7000-8000-000000000020",
  name: "Raka",
  sprites: STARTER_SPRITES,
};

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function recomputeContiguousStarts(scenes: SceneSpec[]): [SceneSpec, ...SceneSpec[]] {
  let cursor = 0;
  const updated = scenes.map((scene) => {
    const next = { ...scene, start_ms: cursor };
    cursor += Math.max(500, scene.duration_ms);
    return next;
  });
  return updated as [SceneSpec, ...SceneSpec[]];
}

function nextUniqueSceneId(scenes: SceneSpec[]): string {
  const used = new Set(scenes.map((s) => s.scene_id));
  let counter = scenes.length + 1;
  while (used.has(`sc_${String(counter).padStart(2, "0")}`)) {
    counter += 1;
  }
  return `sc_${String(counter).padStart(2, "0")}`;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** Accepts any typing and applies a valid length on Enter or when the field loses focus. */
const DurationInput: React.FC<{ valueMs: number; onCommit: (ms: number) => void }> = ({
  valueMs,
  onCommit,
}) => {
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
      id="scene-duration"
      type="text"
      inputMode="decimal"
      className="mb-input mb-mono"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
};

/** Late enough for the opening scene to have drawn itself. */
const INITIAL_PREVIEW_FRAME = 45;
const RULER_STEPS = [0, 0.2, 0.4, 0.6, 0.8, 1];

export const TimelineStudio: React.FC<{ studio: Studio }> = ({ studio }) => {
  const { assetUrls, characters, demo, history, production, videoId } = studio;
  const { document, push: onChangeDocument } = history;
  const playerRef = useRef<PlayerRef>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(document.scenes[0].scene_id);
  const [inspectorTab, setInspectorTab] = useState<"scene" | "style" | "captions" | "audio">(
    "scene"
  );
  const [mobilePanel, setMobilePanel] = useState<"scenes" | "inspector">("scenes");
  const [safeZone, setSafeZone] = useState<SafeZonePlatform>("off");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(INITIAL_PREVIEW_FRAME);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "info" | "ok" | "error";
    text: string;
  } | null>(null);

  const [coEditorOpen, setCoEditorOpen] = useState(false);
  const [coEditorInstruction, setCoEditorInstruction] = useState("");
  const [coEditorLoading, setCoEditorLoading] = useState(false);
  const [coEditorError, setCoEditorError] = useState<string | null>(null);
  const [coEditorProposal, setCoEditorProposal] = useState<CoEditorProposeResponse | null>(null);
  const [selectedMediaIndices, setSelectedMediaIndices] = useState<number[]>([]);

  const activeDocument = coEditorProposal ? coEditorProposal.proposed_document : document;

  const selectedIndex = useMemo(() => {
    const idx = document.scenes.findIndex((s) => s.scene_id === selectedSceneId);
    return idx >= 0 ? idx : 0;
  }, [document.scenes, selectedSceneId]);

  const selectedScene = document.scenes[selectedIndex];
  const durationInFrames = useMemo(
    () => calculateDurationInFrames(activeDocument),
    [activeDocument]
  );
  const totalDurationMs = useMemo(
    () => activeDocument.scenes.reduce((acc, s) => acc + s.duration_ms, 0),
    [activeDocument.scenes]
  );

  // Scenes have to cover the recording. The demo has none, so its last caption stands in.
  const narrationRefMs = useMemo(() => {
    const lastCue = activeDocument.captions.words.at(-1);
    return production?.narration?.duration_ms ?? lastCue?.end_ms ?? totalDurationMs;
  }, [activeDocument.captions.words, production?.narration?.duration_ms, totalDurationMs]);

  const driftMs = totalDurationMs - narrationRefMs;
  const withinDriftLimit = Math.abs(driftMs) <= 250;
  const schemaCheck = useMemo(() => validateSceneDocumentV1(document), [document]);

  const cast = useMemo(
    () =>
      demo
        ? [DEMO_HOST]
        : characters.map((c) => ({
            id: c.id,
            name: c.name,
            sprites: c.approved_sprite_ids_json as Record<string, string>,
          })),
    [characters, demo]
  );
  const castWithSprites = cast.filter((c) => Object.keys(c.sprites).length > 0);
  const sceneHost =
    cast.find((c) => c.id === selectedScene.character_layer?.character_id) ?? castWithSprites[0];

  const identityStyle = (studio.identity?.style_bible_json as StyleTokens | undefined) ?? null;
  const renderJob = studio.activeJobs.find((job) => job.stage === "render");
  const latestExport = production?.exports[0] ?? null;
  const drawing = (sceneId: string) =>
    studio.activeJobs.some((job) => job.stage === "scene_regen" && job.sceneId === sceneId);
  const undrawn = document.scenes.filter(
    (scene) =>
      templateUsesArt(scene.template) &&
      !scene.motion_elements?.length &&
      !scene.background_asset_id &&
      !drawing(scene.scene_id)
  );

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const onFrame = (e: { detail: { frame: number } }) => setCurrentFrame(e.detail.frame);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);

    player.addEventListener("frameupdate", onFrame);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    return () => {
      player.removeEventListener("frameupdate", onFrame);
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
    };
  }, []);

  const togglePlayback = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pause();
    } else {
      player.play();
    }
  }, [isPlaying]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCoEditorOpen((prev) => !prev);
        return;
      }
      if (e.key === "Escape") {
        if (coEditorProposal) {
          setCoEditorProposal(null);
          setSelectedMediaIndices([]);
        } else if (coEditorOpen) {
          setCoEditorOpen(false);
        }
        return;
      }
      if (isEditableElement(e.target)) return;

      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        togglePlayback();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [togglePlayback, coEditorOpen, coEditorProposal]);

  const currentMs = (currentFrame / activeDocument.canvas.fps) * 1000;
  const isHorizontal = activeDocument.canvas.width > activeDocument.canvas.height;
  const playheadPct = Math.min(
    100,
    Math.max(0, totalDurationMs > 0 ? (currentMs / totalDurationMs) * 100 : 0)
  );

  const seekToMs = (ms: number) => {
    const clampedMs = Math.max(0, Math.min(totalDurationMs, ms));
    const targetFrame = Math.round((clampedMs / 1000) * activeDocument.canvas.fps);
    playerRef.current?.seekTo(targetFrame);
    setCurrentFrame(targetFrame);
  };

  const seekToScene = (scene: SceneSpec) => {
    setSelectedSceneId(scene.scene_id);
    const previewOffsetMs = Math.min(1500, Math.floor(scene.duration_ms * 0.6));
    seekToMs(scene.start_ms + previewOffsetMs);
  };

  const handleRulerScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = rulerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekToMs(ratio * totalDurationMs);
  };

  const updateSelectedScene = (patch: Partial<SceneSpec>) => {
    const nextScenes = document.scenes.map((scene, idx) =>
      idx === selectedIndex ? { ...scene, ...patch } : scene
    );
    onChangeDocument({
      ...document,
      scenes: recomputeContiguousStarts(nextScenes),
    });
  };

  const moveScene = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= document.scenes.length) return;
    const copy = [...document.scenes];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChangeDocument({
      ...document,
      scenes: recomputeContiguousStarts(copy),
    });
  };

  const duplicateScene = (idx: number) => {
    if (document.scenes.length >= 40) return;
    const source = document.scenes[idx];
    const newId = nextUniqueSceneId(document.scenes);
    const copyScene: SceneSpec = {
      ...source,
      scene_id: newId,
      overlay: source.overlay ? { ...source.overlay } : null,
      character_layer: source.character_layer ? { ...source.character_layer } : null,
    };
    const nextList = [...document.scenes];
    nextList.splice(idx + 1, 0, copyScene);
    onChangeDocument({ ...document, scenes: recomputeContiguousStarts(nextList) });
    setSelectedSceneId(newId);
  };

  const splitScene = (idx: number) => {
    if (document.scenes.length >= 40) return;
    const source = document.scenes[idx];
    if (source.duration_ms < 1000) return;
    const firstHalf = Math.max(500, Math.round(source.duration_ms / 2 / 50) * 50);
    const secondHalf = Math.max(500, source.duration_ms - firstHalf);
    const newId = nextUniqueSceneId(document.scenes);

    // Each half keeps the words spoken during it.
    const words = source.narration_segment.split(/\s+/);
    const cutAt = Math.max(1, Math.round((words.length * firstHalf) / source.duration_ms));
    const firstScene: SceneSpec = {
      ...source,
      duration_ms: firstHalf,
      narration_segment: words.slice(0, cutAt).join(" "),
      transition_out: "cut",
    };
    const secondScene: SceneSpec = {
      ...source,
      scene_id: newId,
      duration_ms: secondHalf,
      narration_segment: words.slice(cutAt).join(" ") || source.narration_segment,
      overlay: source.overlay ? { ...source.overlay } : null,
      character_layer: source.character_layer ? { ...source.character_layer } : null,
    };

    const nextList = [...document.scenes];
    nextList.splice(idx, 1, firstScene, secondScene);
    onChangeDocument({ ...document, scenes: recomputeContiguousStarts(nextList) });
    setSelectedSceneId(newId);
  };

  const deleteScene = (idx: number) => {
    if (document.scenes.length <= 1) return;
    const nextList = document.scenes.filter((_, i) => i !== idx);
    const nextSelected = nextList[Math.min(idx, nextList.length - 1)];
    onChangeDocument({ ...document, scenes: recomputeContiguousStarts(nextList) });
    setSelectedSceneId(nextSelected.scene_id);
  };

  const addScene = () => {
    if (document.scenes.length >= 40) return;
    const newId = nextUniqueSceneId(document.scenes);
    const newScene: SceneSpec = {
      scene_id: newId,
      template: "illustrated_pan",
      start_ms: totalDurationMs,
      duration_ms: 3000,
      narration_segment: "New scene",
      visual_prompt: "Describe what should be drawn here",
      background_asset_id: null,
      character_layer: null,
      overlay: { headline: "New scene", stat_value: null, badge: null },
      camera_motion: "slow_push_in",
      transition_out: "crossfade",
    };
    const nextScenes = recomputeContiguousStarts([...document.scenes, newScene]);
    onChangeDocument({ ...document, scenes: nextScenes });
    setSelectedSceneId(newId);
  };

  const handleAutoSync = () => {
    if (driftMs === 0) return;
    const targetIdx = document.scenes.length - 1;
    const target = document.scenes[targetIdx];
    const proposed = target.duration_ms - driftMs;
    if (proposed >= 500 && proposed <= 30000) {
      const nextScenes = document.scenes.map((scene, i) =>
        i === targetIdx ? { ...scene, duration_ms: proposed } : scene
      );
      onChangeDocument({ ...document, scenes: recomputeContiguousStarts(nextScenes) });
      setStatusNotice({
        tone: "ok",
        text: `The last scene is now ${(proposed / 1000).toFixed(1)}s, so the scenes end with the narration.`,
      });
    } else {
      const scale = narrationRefMs / Math.max(500, totalDurationMs);
      let running = 0;
      const nextScenes = document.scenes.map((scene, i) => {
        if (i === document.scenes.length - 1) {
          const rem = Math.max(500, narrationRefMs - running);
          return { ...scene, duration_ms: rem };
        }
        const scaled = Math.max(500, Math.round((scene.duration_ms * scale) / 50) * 50);
        running += scaled;
        return { ...scene, duration_ms: scaled };
      });
      onChangeDocument({ ...document, scenes: recomputeContiguousStarts(nextScenes) });
      setStatusNotice({
        tone: "ok",
        text: "Every scene was scaled so the video ends with the narration.",
      });
    }
  };

  const toggleAspectRatio = () => {
    onChangeDocument({
      ...document,
      canvas: isHorizontal
        ? { width: 1080, height: 1920, fps: document.canvas.fps }
        : { width: 1920, height: 1080, fps: document.canvas.fps },
    });
  };

  const handleCoEditorSubmit = async (promptOverride?: string) => {
    const text = (promptOverride ?? coEditorInstruction).trim();
    if (!text) return;

    setCoEditorLoading(true);
    setCoEditorError(null);
    try {
      let proposal: CoEditorProposeResponse;
      if (videoId) {
        proposal = await studioApi.proposeCoEditorEdit(videoId, {
          instruction: text,
          current_document: document,
          selected_scene_id: selectedScene?.scene_id ?? null,
          narration_duration_ms: narrationRefMs,
          identity_locks: { enforce_palette: true, require_character_reference: true },
        });
      } else {
        proposal = proposeLocalCoEditorEdit(
          document,
          text,
          selectedScene?.scene_id ?? document.scenes[0].scene_id,
          { enforce_palette: true, require_character_reference: true }
        );
      }
      setCoEditorProposal(proposal);
      setSelectedMediaIndices([]);
    } catch (err) {
      setCoEditorError(
        err instanceof Error ? err.message : "That edit could not be drafted. Try again."
      );
    } finally {
      setCoEditorLoading(false);
    }
  };

  const handleApplyCoEditorProposal = async () => {
    if (!coEditorProposal) return;
    onChangeDocument(coEditorProposal.proposed_document);

    const optInJobs = coEditorProposal.deferred_media_jobs.filter((_, idx) =>
      selectedMediaIndices.includes(idx)
    );
    for (const job of optInJobs) {
      if (job.kind === "scene_regen" && job.scene_id) {
        const target = coEditorProposal.proposed_document.scenes.find(
          (s) => s.scene_id === job.scene_id
        );
        if (target) {
          await triggerSceneRegen({ ...target, visual_prompt: job.proposed_prompt });
        }
      }
    }

    setStatusNotice({ tone: "ok", text: "Edit applied. Undo brings the old version back." });
    setCoEditorProposal(null);
    setCoEditorInstruction("");
    setSelectedMediaIndices([]);
    setCoEditorOpen(false);
  };

  const triggerSceneRegen = async (scene: SceneSpec) => {
    setStatusNotice(null);
    await studio.run("scene_regen", { scene_id: scene.scene_id, prompt: scene.visual_prompt });
  };

  const drawMissing = async () => {
    for (const scene of undrawn) await triggerSceneRegen(scene);
  };

  const exportBlocker = demo
    ? "Exporting needs a Motivebox server."
    : !schemaCheck.valid
      ? `A scene is incomplete: ${schemaCheck.errors[0]}`
      : !withinDriftLimit
        ? "Match the scenes to the narration before exporting."
        : null;

  const triggerExportMp4 = async () => {
    if (exportBlocker) {
      setStatusNotice({ tone: "error", text: exportBlocker });
      return;
    }
    setStatusNotice(null);
    playerRef.current?.pause();
    await studio.run("render");
  };

  const jobError = studio.failureOf("render") ?? studio.failureOf("scene_regen");
  const sceneNumber = (sceneId: string) =>
    document.scenes.findIndex((s) => s.scene_id === sceneId) + 1;

  return (
    <section
      className="mb-studio-grid"
      data-mobile-panel={mobilePanel}
      aria-label="Canvas"
    >
      {/* Left Pane: Flush Hairline Scene Sequence List */}
      <aside className="mb-pane mb-pane-left" aria-label="Scene sequence">
        <div className="mb-pane-header">
          <h2 className="mb-pane-title">
            <span>Scenes</span>
            <span className="mb-pane-count">{document.scenes.length}</span>
          </h2>
          <button type="button" className="mb-btn mb-btn-sm" onClick={addScene}>
            <Plus size={12} weight="bold" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

        <div className="mb-pane-scroll mb-pane-scroll-flush">
          <div className="mb-scene-list">
            {document.scenes.map((scene, idx) => {
              const selected = idx === selectedIndex;
              return (
                <div
                  key={scene.scene_id}
                  className="mb-scene-strip"
                  data-selected={selected}
                  role="button"
                  tabIndex={0}
                  onClick={() => seekToScene(scene)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      seekToScene(scene);
                    }
                  }}
                >
                  <div className="mb-scene-strip-top">
                    <span className="mb-scene-index">
                      {idx + 1} · {formatTimecode(scene.start_ms)}
                    </span>
                    <span className="mb-scene-duration">
                      {(scene.duration_ms / 1000).toFixed(1)}s
                    </span>
                  </div>

                  <div className="mb-scene-title">
                    {scene.overlay?.headline || scene.narration_segment}
                  </div>

                  <div className="mb-scene-meta">
                    <span className="mb-scene-template-name">
                      {drawing(scene.scene_id) ? "Drawing..." : TEMPLATE_LABELS[scene.template]}
                    </span>
                    <div className="mb-scene-actions">
                      <button
                        type="button"
                        className="mb-micro-icon-btn"
                        title="Move scene up"
                        aria-label={`Move scene ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveScene(idx, -1);
                        }}
                      >
                        <ArrowUp size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="mb-micro-icon-btn"
                        title="Move scene down"
                        aria-label={`Move scene ${idx + 1} down`}
                        disabled={idx === document.scenes.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveScene(idx, 1);
                        }}
                      >
                        <ArrowDown size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="mb-micro-icon-btn"
                        title="Split scene in half"
                        aria-label={`Split scene ${idx + 1}`}
                        disabled={scene.duration_ms < 1000 || document.scenes.length >= 40}
                        onClick={(e) => {
                          e.stopPropagation();
                          splitScene(idx);
                        }}
                      >
                        <Scissors size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="mb-micro-icon-btn"
                        title="Duplicate scene"
                        aria-label={`Duplicate scene ${idx + 1}`}
                        disabled={document.scenes.length >= 40}
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateScene(idx);
                        }}
                      >
                        <Copy size={12} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="mb-micro-icon-btn mb-micro-icon-danger"
                        title="Delete scene"
                        aria-label={`Delete scene ${idx + 1}`}
                        disabled={document.scenes.length <= 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteScene(idx);
                        }}
                      >
                        <Trash size={12} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {undrawn.length > 0 && !demo ? (
          <div className="border-t border-line p-3">
            <button type="button" className="mb-btn w-full" onClick={() => void drawMissing()}>
              Draw {undrawn.length} missing {undrawn.length === 1 ? "visual" : "visuals"}
            </button>
          </div>
        ) : null}
      </aside>

      {/* Center Stage: Monitor HUD + Dark Video Backdrop + 2-Tier Sequence Bay */}
      <div className="mb-stage">
        {/* Monitor Framing & Technical HUD Bar */}
        <div className="mb-stage-hud">
          <div className="mb-stage-hud-left">
            <span className="mb-mono">
              F {String(currentFrame).padStart(3, "0")} / {durationInFrames}
            </span>
          </div>

          <div className="mb-stage-hud-right">
            <select
              aria-label="Platform guides"
              className="mb-stage-select"
              value={safeZone}
              onChange={(e) => setSafeZone(e.target.value as SafeZonePlatform)}
            >
              <option value="off">No guides</option>
              <option value="tiktok">TikTok guide</option>
              <option value="reels">Reels guide</option>
              <option value="shorts">Shorts guide</option>
            </select>

            <div className="mb-stage-aspect" role="group" aria-label="Canvas aspect ratio">
              <button
                type="button"
                className="mb-stage-aspect-btn"
                aria-pressed={!isHorizontal}
                onClick={() => {
                  if (isHorizontal) toggleAspectRatio();
                }}
              >
                9:16
              </button>
              <button
                type="button"
                className="mb-stage-aspect-btn"
                aria-pressed={isHorizontal}
                onClick={() => {
                  if (!isHorizontal) toggleAspectRatio();
                }}
              >
                16:9
              </button>
            </div>
          </div>
        </div>

        <div className="mb-stage-viewport">
          {coEditorProposal ? (
            <div className="mb-preview-pill" role="status">
              <GitDiff size={13} aria-hidden="true" />
              <span>Previewing the edit. Nothing has changed yet.</span>
            </div>
          ) : null}

          <div
            className="mb-player-frame"
            data-aspect={isHorizontal ? "16:9" : "9:16"}
            data-previewing={Boolean(coEditorProposal)}
          >
            <ErrorBoundary fallbackTitle="The preview could not be shown.">
              <Player
                ref={playerRef}
                component={MotiveboxComposition}
                inputProps={{
                  document: activeDocument,
                  assetUrls,
                  includeAudioPreview: true,
                }}
                initialFrame={INITIAL_PREVIEW_FRAME}
                durationInFrames={durationInFrames}
                fps={activeDocument.canvas.fps}
                compositionWidth={activeDocument.canvas.width}
                compositionHeight={activeDocument.canvas.height}
                acknowledgeRemotionLicense
                style={{ width: "100%", height: "100%" }}
                controls={false}
                loop
              />
            </ErrorBoundary>
            <SafeZoneOverlay platform={safeZone} isHorizontal={isHorizontal} />
          </div>
        </div>

        {/* Bottom 2-Tier Sequence Bay */}
        <div className="mb-transport">
          <CoEditorBar
            open={coEditorOpen}
            instruction={coEditorInstruction}
            onInstructionChange={setCoEditorInstruction}
            onSubmit={handleCoEditorSubmit}
            onClose={() => setCoEditorOpen(false)}
            loading={coEditorLoading}
            proposal={coEditorProposal}
            selectedMediaIndices={selectedMediaIndices}
            onToggleMediaIndex={(idx) =>
              setSelectedMediaIndices((prev) =>
                prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
              )
            }
            onApplyProposal={handleApplyCoEditorProposal}
            onDiscardProposal={() => {
              setCoEditorProposal(null);
              setSelectedMediaIndices([]);
            }}
            errorText={coEditorError}
          />

          {statusNotice ? (
            <div className="mb-inline-banner" role="status">
              <span
                className={
                  statusNotice.tone === "error"
                    ? "text-err"
                    : statusNotice.tone === "ok"
                      ? "text-ok"
                      : "text-ink-secondary"
                }
              >
                {statusNotice.text}
              </span>
            </div>
          ) : null}

          {renderJob ? (
            <div className="mb-inline-banner">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <span>{renderJob.progressPct > 0 ? "Exporting video" : "Export is waiting"}</span>
                  <span className="mb-mono">{renderJob.progressPct}%</span>
                </div>
                <div
                  className="mb-progress-track mt-1.5"
                  role="progressbar"
                  aria-label="Export progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={renderJob.progressPct}
                >
                  <div className="mb-progress-fill" style={{ width: `${renderJob.progressPct}%` }} />
                </div>
              </div>
              <button
                type="button"
                className="mb-btn mb-btn-sm"
                onClick={() => void studio.cancel(renderJob.id)}
              >
                Cancel
              </button>
            </div>
          ) : jobError ? (
            <div className="mb-inline-banner" role="alert">
              <span className="text-err">{jobError}</span>
            </div>
          ) : latestExport ? (
            <div className="mb-inline-banner">
              <span className="text-ink-secondary">
                Last export {new Date(latestExport.created_at).toLocaleString([], {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
                , {(latestExport.bytes / 1_000_000).toFixed(1)} MB
              </span>
              <a className="mb-btn mb-btn-sm no-underline" href={latestExport.download_url}>
                <DownloadSimple size={13} aria-hidden="true" />
                <span>Download MP4</span>
              </a>
            </div>
          ) : null}

          {/* Tier 1: Transport & Primary Actions */}
          <div className="mb-transport-row">
            <div className="mb-transport-left">
              <button
                type="button"
                className="mb-btn mb-btn-icon"
                title="Jump to start (00:00)"
                aria-label="Jump to start"
                onClick={() => seekToMs(0)}
              >
                <SkipBack size={14} weight="fill" aria-hidden="true" />
              </button>

              <button type="button" className="mb-btn" onClick={togglePlayback}>
                {isPlaying ? (
                  <>
                    <Pause size={14} weight="fill" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play size={14} weight="fill" className="text-accent-text" aria-hidden="true" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <span className="mb-timecode" aria-label="Playback timecode">
                <span className="mb-timecode-current">{formatTimecode(currentMs)}</span>
                <span className="mb-timecode-sep">/</span>
                <span className="mb-timecode-total">{formatTimecode(totalDurationMs)}</span>
              </span>
            </div>

            <div className="mb-transport-right">
              <button
                type="button"
                className="mb-btn mb-btn-coeditor"
                data-active={coEditorOpen || Boolean(coEditorProposal)}
                aria-expanded={coEditorOpen || Boolean(coEditorProposal)}
                onClick={() => setCoEditorOpen((prev) => !prev)}
              >
                <GitDiff size={14} aria-hidden="true" />
                <span>Ask for an edit</span>
                <kbd className="mb-kbd">⌘K</kbd>
              </button>

              <button
                type="button"
                className="mb-btn mb-btn-primary"
                disabled={Boolean(renderJob) || Boolean(coEditorProposal)}
                onClick={() => void triggerExportMp4()}
              >
                <Export size={14} weight="bold" aria-hidden="true" />
                <span>Export MP4</span>
              </button>
            </div>
          </div>

          {/* Tier 2: Calibrated Timecode Scrub Ruler + Scene Sequence Track + Word-Cue Sub-Track */}
          <div className="mb-timeline-section">
            <div className="mb-timeline-meta">
              <span
                className="mb-sync-telemetry"
                data-state={withinDriftLimit ? "ok" : "warn"}
              >
                {withinDriftLimit ? (
                  <span>Scenes match the narration</span>
                ) : (
                  <span>
                    Scenes run {(Math.abs(driftMs) / 1000).toFixed(1)}s{" "}
                    {driftMs > 0 ? "longer" : "shorter"} than the narration
                  </span>
                )}
                {!withinDriftLimit && !coEditorProposal ? (
                  <button type="button" className="mb-inline-action" onClick={handleAutoSync}>
                    Match them
                  </button>
                ) : null}
              </span>
            </div>

            <div className="mb-sequence-bay" aria-label="Timeline">
              <div
                className="mb-playhead-needle"
                style={{ left: `${playheadPct}%` }}
                aria-hidden="true"
              />

              {/* Click-to-Scrub Timecode Ruler */}
              <div
                ref={rulerRef}
                role="slider"
                tabIndex={0}
                aria-label="Playhead"
                aria-valuemin={0}
                aria-valuemax={Math.round(totalDurationMs)}
                aria-valuenow={Math.round(currentMs)}
                aria-valuetext={formatTimecode(currentMs)}
                onClick={handleRulerScrub}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight") {
                    e.preventDefault();
                    seekToMs(currentMs + 500);
                  } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    seekToMs(currentMs - 500);
                  }
                }}
                className="mb-time-ruler"
              >
                {RULER_STEPS.map((ratio) => (
                  <span key={ratio} className="mb-time-ruler-mark">
                    {((totalDurationMs * ratio) / 1000).toFixed(1)}s
                  </span>
                ))}
              </div>

              {/* Proportional Scene Track */}
              <div className="mb-timeline-inner">
                {activeDocument.scenes.map((scene, idx) => (
                  <button
                    key={scene.scene_id}
                    type="button"
                    className="mb-timeline-block"
                    data-selected={idx === selectedIndex}
                    style={{ flexGrow: Math.max(500, scene.duration_ms), flexBasis: 0 }}
                    onClick={() => seekToScene(scene)}
                    title={`${TEMPLATE_LABELS[scene.template]} · ${(scene.duration_ms / 1000).toFixed(1)}s`}
                  >
                    <span className="mb-timeline-block-num">
                      {idx + 1}
                    </span>
                    <span className="mb-timeline-block-label">
                      {TEMPLATE_LABELS[scene.template]}
                    </span>
                  </button>
                ))}
              </div>

              {/* Word-Cue Rhythm Sub-Track */}
              <div className="mb-cue-track" aria-hidden="true">
                {activeDocument.captions.words.map((cue, idx) => {
                  const leftPct = totalDurationMs > 0 ? (cue.start_ms / totalDurationMs) * 100 : 0;
                  const widthPct =
                    totalDurationMs > 0
                      ? Math.max(0.8, ((cue.end_ms - cue.start_ms) / totalDurationMs) * 100)
                      : 1;
                  return (
                    <span
                      key={`${cue.start_ms}-${idx}`}
                      className="mb-cue-pip"
                      data-emphasis={Boolean(cue.emphasis)}
                      style={{
                        left: `${Math.min(99, leftPct)}%`,
                        width: `${Math.min(100 - leftPct, widthPct)}%`,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Panel Switcher (< 700px: 1-tap toggle between Scenes and Inspector) */}
        <div className="mb-mobile-panel-switch" role="tablist" aria-label="Mobile workspace panel">
          <button
            type="button"
            role="tab"
            aria-selected={mobilePanel === "scenes"}
            className="mb-mobile-panel-tab"
            onClick={() => setMobilePanel("scenes")}
          >
            Scenes ({document.scenes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePanel === "inspector"}
            className="mb-mobile-panel-tab"
            onClick={() => setMobilePanel("inspector")}
          >
            Edit {inspectorTab}
          </button>
        </div>
      </div>

      {/* Right Contextual Inspector: 4 Underline Tabs */}
      <aside className="mb-pane mb-pane-right" aria-label="Scene inspector">
        <div className="mb-inspector-tabs" role="tablist">
          {(
            [
              { id: "scene", label: "Scene" },
              { id: "style", label: "Style" },
              { id: "captions", label: "Captions" },
              { id: "audio", label: "Audio" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={inspectorTab === t.id}
              className="mb-inspector-tab"
              onClick={() => setInspectorTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mb-pane-scroll">
          {inspectorTab === "scene" && selectedScene ? (
            <div>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="scene-template">
                  <span>Layout</span>
                  <span>Scene {selectedIndex + 1}</span>
                </label>
                <select
                  id="scene-template"
                  className="mb-select"
                  value={selectedScene.template}
                  onChange={(e) =>
                    updateSelectedScene({ template: e.target.value as SceneTemplate })
                  }
                >
                  {(Object.keys(TEMPLATE_LABELS) as SceneTemplate[]).map((tpl) => (
                    <option key={tpl} value={tpl}>
                      {TEMPLATE_LABELS[tpl]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-field-group">
                <label className="mb-label" htmlFor="scene-duration">
                  <span>Length</span>
                </label>
                <div className="mb-input-unit">
                  <DurationInput
                    key={selectedScene.scene_id}
                    valueMs={selectedScene.duration_ms}
                    onCommit={(duration_ms) => updateSelectedScene({ duration_ms })}
                  />
                  <span className="mb-input-suffix">sec</span>
                </div>
              </div>

              <div className="mb-field-group">
                <label className="mb-label" htmlFor="scene-headline">
                  <span>Headline</span>
                </label>
                <input
                  id="scene-headline"
                  type="text"
                  className="mb-input"
                  value={selectedScene.overlay?.headline ?? ""}
                  onChange={(e) =>
                    updateSelectedScene({
                      overlay: {
                        ...selectedScene.overlay,
                        headline: e.target.value || null,
                      },
                    })
                  }
                />
              </div>

              <div className="mb-two-up">
                <div className="mb-field-group">
                  <label className="mb-label" htmlFor="scene-badge">
                    <span>Small label</span>
                  </label>
                  <input
                    id="scene-badge"
                    type="text"
                    className="mb-input"
                    value={selectedScene.overlay?.badge ?? ""}
                    onChange={(e) =>
                      updateSelectedScene({
                        overlay: {
                          ...selectedScene.overlay,
                          badge: e.target.value || null,
                        },
                      })
                    }
                  />
                </div>

                <div className="mb-field-group">
                  <label className="mb-label" htmlFor="scene-stat">
                    <span>Number</span>
                  </label>
                  <input
                    id="scene-stat"
                    type="text"
                    className="mb-input"
                    placeholder="e.g. 48 hrs"
                    value={selectedScene.overlay?.stat_value ?? ""}
                    onChange={(e) =>
                      updateSelectedScene({
                        overlay: {
                          ...selectedScene.overlay,
                          stat_value: e.target.value || null,
                        },
                      })
                    }
                  />
                </div>
              </div>

              <div className="mb-two-up">
                <div className="mb-field-group">
                  <label className="mb-label" htmlFor="scene-camera">
                    <span>Camera</span>
                  </label>
                  <select
                    id="scene-camera"
                    className="mb-select"
                    value={selectedScene.camera_motion}
                    onChange={(e) =>
                      updateSelectedScene({ camera_motion: e.target.value as CameraMotion })
                    }
                  >
                    {CAMERA_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mb-field-group">
                  <label className="mb-label" htmlFor="scene-transition">
                    <span>Next transition</span>
                  </label>
                  <select
                    id="scene-transition"
                    className="mb-select"
                    value={selectedScene.transition_out}
                    onChange={(e) =>
                      updateSelectedScene({ transition_out: e.target.value as TransitionKind })
                    }
                  >
                    {TRANSITION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Clean Flush Hairline Toggles (No Boxed Checkbox Cards) */}
              <div className="mb-toggle-list">
                <label className="mb-check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedScene.hide_captions)}
                    onChange={(e) => updateSelectedScene({ hide_captions: e.target.checked })}
                  />
                  <span className="mb-check-label">Hide captions in this scene</span>
                </label>

                <label className="mb-check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedScene.character_layer)}
                    disabled={!sceneHost}
                    onChange={(e) => {
                      if (!e.target.checked || !sceneHost) {
                        updateSelectedScene({ character_layer: null });
                        return;
                      }
                      const expression =
                        "explaining" in sceneHost.sprites
                          ? "explaining"
                          : Object.keys(sceneHost.sprites)[0];
                      updateSelectedScene({
                        character_layer: {
                          character_id: sceneHost.id,
                          sprite_asset_id: sceneHost.sprites[expression],
                          expression,
                          position: "bottom_center",
                        },
                      });
                    }}
                  />
                  <span className="mb-check-label">Show {sceneHost?.name ?? "a host"}</span>
                </label>

                {selectedScene.character_layer ? (
                  <div className="mb-two-up pt-2">
                    <select
                      aria-label="Character expression"
                      className="mb-select"
                      value={selectedScene.character_layer.expression}
                      onChange={(e) =>
                        updateSelectedScene({
                          character_layer: {
                            ...selectedScene.character_layer!,
                            expression: e.target.value,
                            sprite_asset_id:
                              sceneHost?.sprites[e.target.value] ??
                              selectedScene.character_layer!.sprite_asset_id,
                          },
                        })
                      }
                    >
                      {Object.keys(sceneHost?.sprites ?? {}).map((name) => (
                        <option key={name} value={name}>
                          {capitalize(name)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Character position"
                      className="mb-select"
                      value={selectedScene.character_layer.position}
                      onChange={(e) =>
                        updateSelectedScene({
                          character_layer: {
                            ...selectedScene.character_layer!,
                            position: e.target.value as CharacterPosition,
                          },
                        })
                      }
                    >
                      {CHARACTER_POSITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>

              <div className="mb-field-group border-t border-line pt-3">
                <label className="mb-label" htmlFor="scene-prompt">
                  <span>What to draw</span>
                </label>
                <textarea
                  id="scene-prompt"
                  className="mb-textarea"
                  value={selectedScene.visual_prompt}
                  onChange={(e) => updateSelectedScene({ visual_prompt: e.target.value })}
                />
              </div>

              <div className="mb-inspector-footer">
                <button
                  type="button"
                  className="mb-btn mb-btn-lg w-full"
                  disabled={
                    demo ||
                    !templateUsesArt(selectedScene.template) ||
                    !selectedScene.visual_prompt.trim() ||
                    drawing(selectedScene.scene_id)
                  }
                  onClick={() => void triggerSceneRegen(selectedScene)}
                >
                  <ArrowsClockwise size={14} aria-hidden="true" />
                  <span>
                    {drawing(selectedScene.scene_id)
                      ? `Drawing scene ${sceneNumber(selectedScene.scene_id)}...`
                      : selectedScene.motion_elements?.length
                        ? "Draw again"
                        : "Draw visual"}
                  </span>
                </button>
                {!templateUsesArt(selectedScene.template) ? (
                  <p className="mt-2 text-xs text-ink-muted">This layout has no room for a drawing.</p>
                ) : null}
              </div>
            </div>
          ) : null}

          {inspectorTab === "style" ? (
            <StyleInspectorTab
              styleTokens={document.style_tokens}
              identityStyle={identityStyle}
              onChangeStyle={(patch) =>
                onChangeDocument({
                  ...document,
                  style_tokens: { ...document.style_tokens, ...patch },
                })
              }
              onSaveToIdentity={
                demo
                  ? null
                  : async () => {
                      const saved = await studio.saveIdentity({ style: document.style_tokens });
                      setStatusNotice({
                        tone: "ok",
                        text: `Saved as the project's look (version ${saved.version_num}). New episodes start with it.`,
                      });
                    }
              }
            />
          ) : null}

          {inspectorTab === "captions" ? (
            <CaptionsInspectorTab
              captions={document.captions}
              currentMs={currentMs}
              onChangeCaptions={(nextCaptions) =>
                onChangeDocument({ ...document, captions: nextCaptions })
              }
              onSeekToMs={seekToMs}
            />
          ) : null}

          {inspectorTab === "audio" ? (
            <div>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="audio-bgm-track">
                  <span>Music</span>
                </label>
                <select
                  id="audio-bgm-track"
                  className="mb-select"
                  value={document.audio.bgm_asset_id ?? ""}
                  onChange={(e) =>
                    onChangeDocument({
                      ...document,
                      audio: {
                        ...document.audio,
                        bgm_asset_id: e.target.value || null,
                      },
                    })
                  }
                >
                  <option value="">No music</option>
                  {CC0_BGM_TRACKS.map((track) => (
                    <option key={track.assetId} value={track.assetId}>
                      {track.title} · {track.mood}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-field-group">
                <label className="mb-label" htmlFor="bgm-duck">
                  <span>Music level under the voice</span>
                  <span className="mb-mono">{document.audio.bgm_duck_db} dB</span>
                </label>
                <input
                  id="bgm-duck"
                  type="range"
                  className="mb-range"
                  min={-30}
                  max={-12}
                  step={1}
                  value={document.audio.bgm_duck_db}
                  onChange={(e) =>
                    onChangeDocument({
                      ...document,
                      audio: {
                        ...document.audio,
                        bgm_duck_db: Number.parseInt(e.target.value, 10),
                      },
                    })
                  }
                />
              </div>

              <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-secondary">
                Exports are leveled to {document.audio.target_lufs} LUFS, the loudness YouTube,
                TikTok and Reels expect.
              </p>
            </div>
          ) : null}
        </div>
      </aside>
    </section>
  );
};
