import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  ArrowDown,
  ArrowUp,
  ArrowsClockwise,
  Copy,
  Export,
  GitDiff,
  Pause,
  Play,
  Plus,
  Scissors,
  SkipBack,
  Square,
  Trash,
} from "@phosphor-icons/react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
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
import {
  formatIdr,
  formatTimecode,
  studioApi,
  type CoEditorProposeResponse,
  type JobProgressEvent,
} from "../lib/api.js";
import { CC0_BGM_TRACKS } from "../lib/audioCatalog.js";
import { proposeLocalCoEditorEdit } from "../lib/localCoEditor.js";

export interface TimelineStudioProps {
  document: SceneDocumentV1;
  onChangeDocument: (next: SceneDocumentV1) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  identityBaselineStyle: StyleTokens;
  onPromoteStyleToIdentity: (style: StyleTokens) => void;
  assetUrls: Record<string, string>;
  serverOnline: boolean;
  activeVideoId: string | null;
  latestJobEvent: JobProgressEvent | null;
}

const TEMPLATE_LABELS: Record<SceneTemplate, string> = {
  hook_title_card: "Hook Title Card",
  character_explain: "Character Explain",
  split_compare: "Split Compare",
  kinetic_stat_callout: "Kinetic Stat Callout",
  illustrated_pan: "Illustrated Pan",
  outro_cta: "Outro CTA",
  motion_canvas: "Motion Canvas",
};

const CAMERA_OPTIONS: Array<{ value: CameraMotion; label: string }> = [
  { value: "static", label: "Static" },
  { value: "slow_push_in", label: "Slow Push In" },
  { value: "slow_pull_out", label: "Slow Pull Out" },
  { value: "pan_left", label: "Pan Left" },
  { value: "pan_right", label: "Pan Right" },
];

const TRANSITION_OPTIONS: Array<{ value: TransitionKind; label: string }> = [
  { value: "cut", label: "Cut" },
  { value: "crossfade", label: "Crossfade" },
  { value: "soft_wipe_left", label: "Soft Wipe Left" },
  { value: "soft_wipe_up", label: "Soft Wipe Up" },
];

const CHARACTER_EXPRESSION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "neutral", label: "Neutral" },
  { value: "curious", label: "Curious" },
  { value: "explaining", label: "Explaining" },
  { value: "surprised", label: "Surprised" },
];

const CHARACTER_POSITION_OPTIONS: Array<{ value: CharacterPosition; label: string }> = [
  { value: "bottom_center", label: "Bottom Center" },
  { value: "bottom_left", label: "Bottom Left" },
  { value: "bottom_right", label: "Bottom Right" },
  { value: "center_stage", label: "Center Stage" },
];

const DEFAULT_HOST_CHARACTER_LAYER = {
  character_id: "01950100-0000-7000-8000-000000000020",
  sprite_asset_id: "01950100-0000-7000-8000-000000000021",
  expression: "explaining",
  position: "bottom_center" as CharacterPosition,
};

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

const INITIAL_PREVIEW_FRAME = 18;
const RULER_STEPS = [0, 0.2, 0.4, 0.6, 0.8, 1];

export const TimelineStudio: React.FC<TimelineStudioProps> = ({
  document,
  onChangeDocument,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  identityBaselineStyle,
  onPromoteStyleToIdentity,
  assetUrls,
  serverOnline,
  activeVideoId,
  latestJobEvent,
}) => {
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
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Cmd+K AI Co-Editor State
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

  const narrationRefMs = useMemo(() => {
    const lastCue = activeDocument.captions.words[activeDocument.captions.words.length - 1];
    return lastCue ? lastCue.end_ms : totalDurationMs;
  }, [activeDocument.captions.words, totalDurationMs]);

  const driftMs = totalDurationMs - narrationRefMs;
  const withinDriftLimit = Math.abs(driftMs) <= 250;
  const schemaCheck = useMemo(() => validateSceneDocumentV1(document), [document]);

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

      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) onRedo();
        } else if (canUndo) {
          onUndo();
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "y" && canRedo) {
        e.preventDefault();
        onRedo();
        return;
      }
      if (e.code === "Space" && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        togglePlayback();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canUndo, canRedo, onUndo, onRedo, togglePlayback, coEditorOpen, coEditorProposal]);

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
    const previewOffsetMs = Math.min(500, Math.floor(scene.duration_ms * 0.25));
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

    const firstScene: SceneSpec = { ...source, duration_ms: firstHalf };
    const secondScene: SceneSpec = {
      ...source,
      scene_id: newId,
      duration_ms: secondHalf,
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
      narration_segment: "Add spoken narration for this scene.",
      visual_prompt: "Cool carbon editorial 2D studio illustration, clean shapes, no text",
      background_asset_id: null,
      character_layer: null,
      overlay: { headline: "New Scene", stat_value: null, badge: "NEW CHAPTER" },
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
        text: `Auto-synced ${target.scene_id} duration to ${(proposed / 1000).toFixed(2)}s (0ms narration drift).`,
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
        text: "Distributed scene pacing to match narration duration (0ms drift).",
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
      if (serverOnline && activeVideoId) {
        proposal = await studioApi.proposeCoEditorEdit(activeVideoId, {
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
        err instanceof Error ? err.message : "Failed to draft Co-Editor patch proposal."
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
    const totalCredits =
      coEditorProposal.estimated_credits +
      optInJobs.reduce((sum, j) => sum + j.estimated_credits, 0);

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

    setStatusNotice({
      tone: "ok",
      text: `Applied Co-Editor patch (${coEditorProposal.applied_patches.length} patches · ${totalCredits} cr). Press Cmd+Z to undo.`,
    });
    setCoEditorProposal(null);
    setCoEditorInstruction("");
    setSelectedMediaIndices([]);
    setCoEditorOpen(false);
  };

  const triggerSceneRegen = async (scene: SceneSpec) => {
    if (!serverOnline || !activeVideoId) {
      setStatusNotice({
        tone: "info",
        text: `Preview Mode: scene "${scene.scene_id}" motion regen validated locally. Start motivebox-server to run live LLM motion generation.`,
      });
      return;
    }
    setSubmitting(true);
    setStatusNotice(null);
    try {
      const job = await studioApi.enqueueStage(activeVideoId, "scene_regen", {
        scene_id: scene.scene_id,
        prompt: scene.visual_prompt,
        aspect_ratio: isHorizontal ? "16:9" : "9:16",
      });
      setActiveJobId(job.id);
      setStatusNotice({
        tone: "ok",
        text: `Regenerating ${scene.scene_id} (Job ${job.id.slice(0, 8)}). Neighboring scenes remain locked.`,
      });
    } catch (err) {
      setStatusNotice({
        tone: "error",
        text: `Scene regeneration failed: ${err instanceof Error ? err.message : "unknown error"}. Credits were not deducted.`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const triggerExportMp4 = async () => {
    if (!schemaCheck.valid) {
      setStatusNotice({
        tone: "error",
        text: `Cannot export: ${schemaCheck.errors[0]}`,
      });
      return;
    }
    if (!serverOnline || !activeVideoId) {
      setStatusNotice({
        tone: "info",
        text: "Preview Mode: SceneDocumentV1 validated cleanly. Start motivebox-server + motivebox-renderer to export 1080p MP4.",
      });
      return;
    }
    setSubmitting(true);
    setStatusNotice(null);
    try {
      const job = await studioApi.enqueueStage(activeVideoId, "render", {
        scene_document: document,
        narration_duration_ms: narrationRefMs,
        preset: "1080p_mp4",
      });
      setActiveJobId(job.id);
      setStatusNotice({
        tone: "ok",
        text: `1080p MP4 export queued (Job ${job.id.slice(0, 8)}). Mastering audio at ${document.audio.target_lufs} LUFS.`,
      });
    } catch (err) {
      setStatusNotice({
        tone: "error",
        text: `Export failed to enqueue: ${err instanceof Error ? err.message : "unknown error"}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelActiveJob = async () => {
    if (!activeJobId || !serverOnline) return;
    try {
      await studioApi.cancelJob(activeJobId);
      setStatusNotice({ tone: "info", text: `Cancel requested for job ${activeJobId.slice(0, 8)}.` });
      setActiveJobId(null);
    } catch (err) {
      setStatusNotice({
        tone: "error",
        text: `Cancel failed: ${err instanceof Error ? err.message : "unknown error"}`,
      });
    }
  };

  const exportCredits = Math.max(1, Math.ceil(totalDurationMs / 30000)) * 6;
  const exportIdr = exportCredits * 200;

  return (
    <section
      className="mb-studio-grid"
      data-mobile-panel={mobilePanel}
      aria-label="Scene and Timeline Studio"
    >
      {/* Left Pane: Flush Hairline Scene Sequence List */}
      <aside className="mb-pane mb-pane-left" aria-label="Scene sequence">
        <div className="mb-pane-header">
          <h2 className="mb-pane-title">
            <span>SCENE SEQUENCE</span>
            <span className="mb-pane-count">{String(document.scenes.length).padStart(2, "0")}</span>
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
                      {String(idx + 1).padStart(2, "0")} · {formatTimecode(scene.start_ms)}
                    </span>
                    <span className="mb-scene-duration">
                      {(scene.duration_ms / 1000).toFixed(1)}s
                    </span>
                  </div>

                  <div className="mb-scene-title">
                    {scene.overlay?.headline || scene.narration_segment}
                  </div>

                  <div className="mb-scene-meta">
                    <span className="mb-scene-template-name">{TEMPLATE_LABELS[scene.template]}</span>
                    <div className="mb-scene-actions">
                      <button
                        type="button"
                        className="mb-micro-icon-btn"
                        title="Move scene up"
                        aria-label={`Move ${scene.scene_id} up`}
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
                        aria-label={`Move ${scene.scene_id} down`}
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
                        aria-label={`Split ${scene.scene_id}`}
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
                        aria-label={`Duplicate ${scene.scene_id}`}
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
                        aria-label={`Delete ${scene.scene_id}`}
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
      </aside>

      {/* Center Stage: Monitor HUD + Dark Video Backdrop + 2-Tier Sequence Bay */}
      <div className="mb-stage">
        {/* Monitor Framing & Technical HUD Bar */}
        <div className="mb-stage-hud">
          <div className="mb-stage-hud-left">
            <span className="mb-mono">
              F {String(currentFrame).padStart(3, "0")} / {durationInFrames}
            </span>
            <span className="mb-stage-hud-sep" aria-hidden="true">
              ·
            </span>
            <span className="mb-mono">
              {selectedScene?.scene_id ?? "sc_01"} ({selectedScene ? TEMPLATE_LABELS[selectedScene.template] : ""})
            </span>
          </div>

          <div className="mb-stage-hud-right">
            <select
              aria-label="Platform safe zone overlay"
              className="mb-stage-select"
              value={safeZone}
              onChange={(e) => setSafeZone(e.target.value as SafeZonePlatform)}
            >
              <option value="off">Safe: Off</option>
              <option value="tiktok">TikTok Guide</option>
              <option value="reels">Reels Guide</option>
              <option value="shorts">Shorts Guide</option>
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
              <span>Dry-Run Patch Active · Click Apply Patch to commit</span>
            </div>
          ) : null}

          <div
            className="mb-player-frame"
            data-aspect={isHorizontal ? "16:9" : "9:16"}
            data-previewing={Boolean(coEditorProposal)}
          >
            <ErrorBoundary fallbackTitle="Remotion preview could not mount in this viewport.">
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
            serverOnline={serverOnline}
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
              {activeJobId ? (
                <button type="button" className="mb-btn mb-btn-sm" onClick={handleCancelActiveJob}>
                  <Square size={12} aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {latestJobEvent && latestJobEvent.status === "running" ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>
                  Stage: <strong className="text-ink">{latestJobEvent.stage}</strong>
                  {latestJobEvent.message ? `: ${latestJobEvent.message}` : ""}
                </span>
                <span className="mb-mono">{latestJobEvent.progress_pct}%</span>
              </div>
              <div className="mb-progress-track">
                <div
                  className="mb-progress-fill"
                  style={{ width: `${latestJobEvent.progress_pct}%` }}
                />
              </div>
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

              <div className="mb-history-group" role="group" aria-label="Edit history">
                <button
                  type="button"
                  className="mb-btn mb-btn-icon"
                  title="Undo (Cmd+Z)"
                  aria-label="Undo"
                  disabled={!canUndo}
                  onClick={onUndo}
                >
                  <ArrowCounterClockwise size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="mb-btn mb-btn-icon"
                  title="Redo (Cmd+Shift+Z)"
                  aria-label="Redo"
                  disabled={!canRedo}
                  onClick={onRedo}
                >
                  <ArrowClockwise size={14} aria-hidden="true" />
                </button>
              </div>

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
                <span>Patch Edit</span>
                <kbd className="mb-kbd">⌘K</kbd>
              </button>

              <button
                type="button"
                className="mb-btn mb-btn-primary"
                disabled={submitting}
                onClick={triggerExportMp4}
              >
                <Export size={14} weight="bold" aria-hidden="true" />
                <span>Export MP4</span>
                <span className="mb-cost-chip">{exportCredits} cr</span>
              </button>
            </div>
          </div>

          {/* Tier 2: Calibrated Timecode Scrub Ruler + Scene Sequence Track + Word-Cue Sub-Track */}
          <div className="mb-timeline-section">
            <div className="mb-timeline-meta">
              <span className="mb-micro-label">
                SEQUENCE · {activeDocument.scenes.length} SCENES · {activeDocument.captions.words.length} CUES
              </span>
              <span
                className="mb-sync-telemetry"
                data-state={withinDriftLimit ? "ok" : "warn"}
                title="Sum of scene durations compared to narration audio (±250ms Phase 0 limit)"
              >
                <span className="mb-sync-dot" aria-hidden="true" />
                <span>Drift</span>
                <span className="mb-sync-value">
                  {driftMs >= 0 ? `+${driftMs}` : driftMs}ms
                </span>
                {driftMs !== 0 && !coEditorProposal ? (
                  <button
                    type="button"
                    className="mb-inline-action"
                    onClick={handleAutoSync}
                    title="Snap timeline duration to narration length (0ms drift)"
                  >
                    Auto-Sync
                  </button>
                ) : null}
                <span className="mb-timecode-sep">·</span>
                <span className="mb-sync-fps">{activeDocument.canvas.fps} FPS</span>
              </span>
            </div>

            <div className="mb-sequence-bay" aria-label="Multi-track sequence timeline">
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
                aria-label="Timeline scrub ruler"
                aria-valuemin={0}
                aria-valuemax={Math.round(totalDurationMs)}
                aria-valuenow={Math.round(currentMs)}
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
                    title={`${scene.scene_id} · ${TEMPLATE_LABELS[scene.template]} · ${(scene.duration_ms / 1000).toFixed(1)}s`}
                  >
                    <span className="mb-timeline-block-num">
                      {String(idx + 1).padStart(2, "0")}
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
            Inspector ({inspectorTab})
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
                  <span>Template</span>
                  <span className="mb-mono">{selectedScene.scene_id}</span>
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
                  <span>Duration</span>
                  <span className="mb-mono">{(selectedScene.duration_ms / 1000).toFixed(1)}s</span>
                </label>
                <div className="mb-input-unit">
                  <input
                    id="scene-duration"
                    type="number"
                    min={500}
                    max={30000}
                    step={100}
                    className="mb-input mb-mono"
                    value={selectedScene.duration_ms}
                    onChange={(e) => {
                      const parsed = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(parsed) && parsed >= 500) {
                        updateSelectedScene({ duration_ms: parsed });
                      }
                    }}
                  />
                  <span className="mb-input-suffix">ms</span>
                </div>
              </div>

              <div className="mb-field-group">
                <label className="mb-label" htmlFor="scene-headline">
                  <span>Overlay Headline</span>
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
                    <span>Topic Tag</span>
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
                    <span>Stat Callout</span>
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
                    <span>Camera Motion</span>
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
                    <span>Exit Cut</span>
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
                  <span className="mb-check-label">Suppress captions on this scene</span>
                </label>

                <label className="mb-check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedScene.character_layer)}
                    onChange={(e) =>
                      updateSelectedScene({
                        character_layer: e.target.checked ? { ...DEFAULT_HOST_CHARACTER_LAYER } : null,
                      })
                    }
                  />
                  <span className="mb-check-label">Show Host Character (Raka)</span>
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
                          },
                        })
                      }
                    >
                      {CHARACTER_EXPRESSION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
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
                  <span>Visual Direction (Locked to Identity)</span>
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
                  disabled={submitting}
                  onClick={() => triggerSceneRegen(selectedScene)}
                >
                  <ArrowsClockwise size={14} aria-hidden="true" />
                  <span>Regenerate Scene Visual</span>
                  <span className="mb-cost-chip">8 cr</span>
                </button>
              </div>
            </div>
          ) : null}

          {inspectorTab === "style" ? (
            <StyleInspectorTab
              styleTokens={document.style_tokens}
              identityBaselineStyle={identityBaselineStyle}
              onChangeStyle={(patch) =>
                onChangeDocument({
                  ...document,
                  style_tokens: { ...document.style_tokens, ...patch },
                })
              }
              onResetToIdentity={() =>
                onChangeDocument({
                  ...document,
                  style_tokens: { ...identityBaselineStyle },
                })
              }
              onPromoteToIdentity={() => {
                onPromoteStyleToIdentity(document.style_tokens);
                setStatusNotice({
                  tone: "ok",
                  text: "Promoted video style overrides as the new Project Identity baseline.",
                });
              }}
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
                  <span>Background Score (CC0)</span>
                  <span className="mb-mono">Live Preview</span>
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
                  <option value="">None (Narration Only)</option>
                  {CC0_BGM_TRACKS.map((track) => (
                    <option key={track.assetId} value={track.assetId}>
                      {track.title} · {track.mood}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-field-group">
                <label className="mb-label" htmlFor="bgm-duck">
                  <span>Sidechain Ducking</span>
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

              <div className="mb-field-group border-t border-line pt-3">
                <div className="mb-label">
                  <span>Mastering Target (EBU R128)</span>
                  <span className="mb-mono">{document.audio.target_lufs} LUFS</span>
                </div>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  Two-pass FFmpeg loudnorm (TP -1.5 dB, LRA 11) with bundled CC0 transition cues.
                </p>
              </div>

              <div className="mb-inspector-footer space-y-2.5">
                <div className="mb-label">
                  <span>Schema Gate (SceneDocumentV1)</span>
                  <span
                    className={`mb-badge ${schemaCheck.valid ? "mb-badge-ok" : "mb-badge-danger"}`}
                  >
                    {schemaCheck.valid ? "Valid" : `${schemaCheck.errors.length} errors`}
                  </span>
                </div>

                {!schemaCheck.valid ? (
                  <div className="text-xs text-err">{schemaCheck.errors.join("; ")}</div>
                ) : null}

                <div className="mb-label">
                  <span>Estimated Export Cost (PAYG)</span>
                  <span className="mb-mono text-accent-text">
                    {exportCredits} cr · {formatIdr(exportIdr)}
                  </span>
                </div>

                <button
                  type="button"
                  className="mb-btn mb-btn-primary mb-btn-lg mt-1 w-full"
                  disabled={submitting || !schemaCheck.valid}
                  onClick={triggerExportMp4}
                >
                  <Export size={14} weight="bold" aria-hidden="true" />
                  <span>Export 1080p MP4</span>
                  <span className="mb-cost-chip">{exportCredits} cr</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </aside>
    </section>
  );
};
