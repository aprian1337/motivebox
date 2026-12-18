import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  ArrowDown,
  ArrowUp,
  Film,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Square,
} from "lucide-react";
import {
  MotiveboxComposition,
  calculateDurationInFrames,
} from "@motivebox/compositions";
import {
  validateSceneDocumentV1,
  type CameraMotion,
  type CaptionStyle,
  type SceneDocumentV1,
  type SceneSpec,
  type SceneTemplate,
  type TransitionKind,
} from "@motivebox/contracts";
import {
  formatIdr,
  formatTimecode,
  studioApi,
  type JobProgressEvent,
} from "../lib/api.js";

export interface TimelineStudioProps {
  document: SceneDocumentV1;
  onChangeDocument: (next: SceneDocumentV1) => void;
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

function recomputeContiguousStarts(scenes: SceneSpec[]): [SceneSpec, ...SceneSpec[]] {
  let cursor = 0;
  const updated = scenes.map((scene) => {
    const next = { ...scene, start_ms: cursor };
    cursor += Math.max(500, scene.duration_ms);
    return next;
  });
  return updated as [SceneSpec, ...SceneSpec[]];
}

const INITIAL_PREVIEW_FRAME = 18;

export const TimelineStudio: React.FC<TimelineStudioProps> = ({
  document,
  onChangeDocument,
  assetUrls,
  serverOnline,
  activeVideoId,
  latestJobEvent,
}) => {
  const playerRef = useRef<PlayerRef>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(document.scenes[0].scene_id);
  const [inspectorTab, setInspectorTab] = useState<"scene" | "captions" | "export">("scene");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentFrame, setCurrentFrame] = useState(INITIAL_PREVIEW_FRAME);
  const [statusNotice, setStatusNotice] = useState<{
    tone: "info" | "ok" | "error";
    text: string;
  } | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedIndex = useMemo(() => {
    const idx = document.scenes.findIndex((s) => s.scene_id === selectedSceneId);
    return idx >= 0 ? idx : 0;
  }, [document.scenes, selectedSceneId]);

  const selectedScene = document.scenes[selectedIndex];
  const durationInFrames = useMemo(() => calculateDurationInFrames(document), [document]);
  const totalDurationMs = useMemo(
    () => document.scenes.reduce((acc, s) => acc + s.duration_ms, 0),
    [document.scenes]
  );

  // Reference narration duration from word cues (or totalDurationMs if no cues yet)
  const narrationRefMs = useMemo(() => {
    const lastCue = document.captions.words[document.captions.words.length - 1];
    return lastCue ? lastCue.end_ms : totalDurationMs;
  }, [document.captions.words, totalDurationMs]);

  const driftMs = totalDurationMs - narrationRefMs;
  const withinDriftLimit = Math.abs(driftMs) <= 250;
  const schemaCheck = useMemo(() => validateSceneDocumentV1(document), [document]);

  // Sync playhead readout from @remotion/player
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

  const currentMs = (currentFrame / document.canvas.fps) * 1000;
  const isHorizontal = document.canvas.width > document.canvas.height;

  const seekToScene = (scene: SceneSpec) => {
    setSelectedSceneId(scene.scene_id);
    // Land past spring entrance so clicking any scene strip immediately shows a fully composed frame.
    const previewOffsetMs = Math.min(500, Math.floor(scene.duration_ms * 0.25));
    const targetFrame = Math.round(((scene.start_ms + previewOffsetMs) / 1000) * document.canvas.fps);
    playerRef.current?.seekTo(targetFrame);
    setCurrentFrame(targetFrame);
  };

  const togglePlayback = () => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      player.pause();
    } else {
      player.play();
    }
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

  const addScene = () => {
    if (document.scenes.length >= 40) return;
    const nextNum = document.scenes.length + 1;
    const newId = `sc_${String(nextNum).padStart(2, "0")}`;
    const newScene: SceneSpec = {
      scene_id: newId,
      template: "illustrated_pan",
      start_ms: totalDurationMs,
      duration_ms: 3000,
      narration_segment: "Tambahkan narasi adegan baru di sini.",
      visual_prompt: "Warm editorial 2D studio illustration, clean lines, no text",
      background_asset_id: null,
      character_layer: null,
      overlay: { headline: "Adegan Baru", stat_value: null, badge: "BAB BARU" },
      camera_motion: "slow_push_in",
      transition_out: "crossfade",
    };
    const nextScenes = recomputeContiguousStarts([...document.scenes, newScene]);
    onChangeDocument({ ...document, scenes: nextScenes });
    setSelectedSceneId(newId);
  };

  const toggleAspectRatio = () => {
    onChangeDocument({
      ...document,
      canvas: isHorizontal
        ? { width: 1080, height: 1920, fps: document.canvas.fps }
        : { width: 1920, height: 1080, fps: document.canvas.fps },
    });
  };

  const triggerSceneRegen = async (scene: SceneSpec) => {
    if (!serverOnline || !activeVideoId) {
      setStatusNotice({
        tone: "info",
        text: `Preview Mode: scene "${scene.scene_id}" queued locally (8 cr). Connect motivebox-server to run live fal.ai generation.`,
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
        text: `Regenerating ${scene.scene_id} (Job ${job.id.slice(0, 8)}). Neighboring scenes stay locked.`,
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

  // Transparent PAYG export estimate (6 cr per 30s block)
  const exportCredits = Math.max(1, Math.ceil(totalDurationMs / 30000)) * 6;
  const exportIdr = exportCredits * 200;

  return (
    <section className="mb-studio-grid" aria-label="Scene and Timeline Studio">
      {/* Left Rail: Numbered Scene Strips */}
      <aside className="mb-pane mb-pane-left" aria-label="Scene list">
        <div className="mb-pane-header">
          <h2 className="mb-pane-title">
            <span>Scenes</span>
            <span className="mb-pane-count">{document.scenes.length}</span>
          </h2>
          <button type="button" className="mb-btn mb-btn-sm" onClick={addScene}>
            <Plus size={13} strokeWidth={1.75} />
            <span>Add</span>
          </button>
        </div>

        <div className="mb-pane-scroll">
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
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="mb-scene-duration">
                      {(scene.duration_ms / 1000).toFixed(1)}s
                    </span>
                  </div>

                  <div className="mb-scene-title">
                    {scene.overlay?.headline || scene.narration_segment}
                  </div>

                  <div className="mb-scene-meta">
                    <span>{TEMPLATE_LABELS[scene.template]}</span>
                    <div className="mb-scene-actions">
                      <button
                        type="button"
                        className="mb-micro-icon-btn"
                        aria-label={`Move ${scene.scene_id} up`}
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveScene(idx, -1);
                        }}
                      >
                        <ArrowUp size={12} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        className="mb-micro-icon-btn"
                        aria-label={`Move ${scene.scene_id} down`}
                        disabled={idx === document.scenes.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveScene(idx, 1);
                        }}
                      >
                        <ArrowDown size={12} strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Center Stage: Live @remotion/player + 2-Tier Broadcast Transport + Timeline */}
      <main className="mb-stage">
        <div className="mb-stage-viewport">
          <div
            className="mb-player-frame"
            data-aspect={isHorizontal ? "16:9" : "9:16"}
          >
            <Player
              ref={playerRef}
              component={MotiveboxComposition}
              inputProps={{
                document,
                assetUrls,
                includeAudioPreview: true,
              }}
              initialFrame={INITIAL_PREVIEW_FRAME}
              durationInFrames={durationInFrames}
              fps={document.canvas.fps}
              compositionWidth={document.canvas.width}
              compositionHeight={document.canvas.height}
              style={{ width: "100%", height: "100%" }}
              controls={false}
              loop
            />
          </div>
        </div>

        <div className="mb-transport">
          {statusNotice ? (
            <div className="mb-inline-banner" role="status">
              <span
                style={{
                  color:
                    statusNotice.tone === "error"
                      ? "var(--mb-semantic-danger)"
                      : statusNotice.tone === "ok"
                        ? "var(--mb-semantic-success)"
                        : "var(--mb-ink-secondary)",
                }}
              >
                {statusNotice.text}
              </span>
              {activeJobId ? (
                <button type="button" className="mb-btn mb-btn-sm" onClick={handleCancelActiveJob}>
                  <Square size={12} strokeWidth={1.75} />
                  <span>Cancel</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {latestJobEvent && latestJobEvent.status === "running" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 12,
                  color: "var(--mb-ink-secondary)",
                }}
              >
                <span>
                  Stage: <span style={{ fontWeight: 600, color: "var(--mb-ink-primary)" }}>{latestJobEvent.stage}</span>
                  {latestJobEvent.message ? ` — ${latestJobEvent.message}` : ""}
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

          {/* Row 1: Action Deck — every interactive control locked to 32px height */}
          <div className="mb-transport-row">
            <div className="mb-transport-left">
              <button
                type="button"
                className="mb-btn"
                onClick={togglePlayback}
              >
                {isPlaying ? (
                  <>
                    <Pause size={14} strokeWidth={1.75} />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play size={14} strokeWidth={1.75} style={{ color: "var(--mb-brand-primary-text)" }} />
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
              <div className="mb-segmented" role="group" aria-label="Canvas aspect ratio">
                <button
                  type="button"
                  className="mb-segmented-btn"
                  aria-pressed={!isHorizontal}
                  onClick={() => {
                    if (isHorizontal) toggleAspectRatio();
                  }}
                >
                  9:16
                </button>
                <button
                  type="button"
                  className="mb-segmented-btn"
                  aria-pressed={isHorizontal}
                  onClick={() => {
                    if (!isHorizontal) toggleAspectRatio();
                  }}
                >
                  16:9
                </button>
              </div>

              <button
                type="button"
                className="mb-btn mb-btn-primary"
                disabled={submitting}
                onClick={triggerExportMp4}
              >
                <Film size={14} strokeWidth={1.75} />
                <span>Export 1080p MP4</span>
                <span className="mb-cost-chip">{exportCredits} cr</span>
              </button>
            </div>
          </div>

          {/* Row 2 & 3: Quiet Track Meta Strip + Proportional Scene Track w/ Playhead Needle */}
          <div className="mb-timeline-section">
            <div className="mb-timeline-meta">
              <span className="mb-micro-label">
                Timeline · {document.scenes.length} Scenes
              </span>
              <span
                className="mb-sync-telemetry"
                data-state={withinDriftLimit ? "ok" : "warn"}
                title="Sum of scene durations compared to narration audio (±250ms Phase 0 limit)"
              >
                <span className="mb-sync-dot" />
                <span>Sync</span>
                <span className="mb-sync-value">
                  {driftMs >= 0 ? `+${driftMs}` : driftMs}ms
                </span>
                <span className="mb-timecode-sep">·</span>
                <span className="mb-sync-fps">{document.canvas.fps} FPS</span>
              </span>
            </div>

            <div className="mb-timeline-track" aria-label="Scene timeline track">
              <div
                className="mb-playhead-needle"
                style={{
                  left: `${Math.min(100, Math.max(0, totalDurationMs > 0 ? (currentMs / totalDurationMs) * 100 : 0))}%`,
                }}
              />
              {document.scenes.map((scene, idx) => (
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
          </div>
        </div>
      </main>

      {/* Right Inspector: Underline Tabs (44px aligned with Left Rail) */}
      <aside className="mb-pane mb-pane-right" aria-label="Scene inspector">
        <div className="mb-inspector-tabs" role="tablist">
          {(
            [
              { id: "scene", label: "Scene" },
              { id: "captions", label: "Captions" },
              { id: "export", label: "Audio & Export" },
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

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="mb-field-group">
                  <label className="mb-label" htmlFor="scene-badge">
                    <span>Badge</span>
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
                    placeholder="e.g. 48 jam"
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

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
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
                    <span>Exit Transition</span>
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

              <div className="mb-field-group">
                <label className="mb-label" htmlFor="scene-prompt">
                  <span>Visual Prompt (Locked to Project Identity)</span>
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
                  className="mb-btn mb-btn-lg"
                  style={{ width: "100%" }}
                  disabled={submitting}
                  onClick={() => triggerSceneRegen(selectedScene)}
                >
                  <RefreshCw size={14} strokeWidth={1.75} />
                  <span>Regenerate Scene Visual</span>
                  <span className="mb-cost-chip">8 cr</span>
                </button>
              </div>
            </div>
          ) : null}

          {inspectorTab === "captions" ? (
            <div>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="caption-style">
                  <span>Caption Style</span>
                </label>
                <select
                  id="caption-style"
                  className="mb-select"
                  value={document.captions.style}
                  onChange={(e) =>
                    onChangeDocument({
                      ...document,
                      captions: { ...document.captions, style: e.target.value as CaptionStyle },
                    })
                  }
                >
                  <option value="word_highlight_pill">Word Highlight Pill</option>
                  <option value="clean_subtitle_bar">Clean Subtitle Bar</option>
                  <option value="kinetic_pop">Kinetic Pop</option>
                </select>
              </div>

              <div className="mb-field-group">
                <label className="mb-label" htmlFor="caption-safe-bottom">
                  <span>Bottom Safe Zone (Reels / Shorts)</span>
                  <span className="mb-mono">{document.captions.safe_bottom_px}px</span>
                </label>
                <input
                  id="caption-safe-bottom"
                  type="range"
                  className="mb-range"
                  min={140}
                  max={440}
                  step={10}
                  value={document.captions.safe_bottom_px}
                  onChange={(e) =>
                    onChangeDocument({
                      ...document,
                      captions: {
                        ...document.captions,
                        safe_bottom_px: Number.parseInt(e.target.value, 10),
                      },
                    })
                  }
                />
              </div>

              <div className="mb-label" style={{ marginBottom: 8 }}>
                <span>Word Cues ({document.captions.words.length})</span>
                <span className="mb-mono">ms</span>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {document.captions.words.map((cue, idx) => (
                  <div
                    key={`${cue.start_ms}-${idx}`}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 68px 68px",
                      gap: 6,
                      alignItems: "center",
                    }}
                  >
                    <input
                      type="text"
                      aria-label={`Word ${idx + 1}`}
                      className="mb-input"
                      value={cue.word}
                      onChange={(e) => {
                        const words = document.captions.words.map((w, i) =>
                          i === idx ? { ...w, word: e.target.value } : w
                        );
                        onChangeDocument({
                          ...document,
                          captions: { ...document.captions, words },
                        });
                      }}
                    />
                    <input
                      type="number"
                      aria-label={`Word ${idx + 1} start ms`}
                      className="mb-input mb-mono"
                      value={cue.start_ms}
                      onChange={(e) => {
                        const val = Number.parseInt(e.target.value, 10) || 0;
                        const words = document.captions.words.map((w, i) =>
                          i === idx ? { ...w, start_ms: Math.max(0, val) } : w
                        );
                        onChangeDocument({
                          ...document,
                          captions: { ...document.captions, words },
                        });
                      }}
                    />
                    <input
                      type="number"
                      aria-label={`Word ${idx + 1} end ms`}
                      className="mb-input mb-mono"
                      value={cue.end_ms}
                      onChange={(e) => {
                        const val = Number.parseInt(e.target.value, 10) || 0;
                        const words = document.captions.words.map((w, i) =>
                          i === idx ? { ...w, end_ms: Math.max(w.start_ms, val) } : w
                        );
                        onChangeDocument({
                          ...document,
                          captions: { ...document.captions, words },
                        });
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {inspectorTab === "export" ? (
            <div>
              <div className="mb-field-group">
                <label className="mb-label" htmlFor="bgm-duck">
                  <span>BGM Sidechain Ducking</span>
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

              <div className="mb-field-group">
                <div className="mb-label">
                  <span>Mastering Target (EBU R128)</span>
                  <span className="mb-mono">{document.audio.target_lufs} LUFS</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--mb-ink-secondary)" }}>
                  2-pass FFmpeg loudnorm (TP -1.5 dB, LRA 11) with bundled CC0 transition SFX.
                </div>
              </div>

              <div
                className="mb-inspector-footer"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div className="mb-label">
                  <span>Schema Gate (SceneDocumentV1)</span>
                  <span className={`mb-badge ${schemaCheck.valid ? "mb-badge-ok" : "mb-badge-danger"}`}>
                    {schemaCheck.valid ? "Valid" : `${schemaCheck.errors.length} errors`}
                  </span>
                </div>

                {!schemaCheck.valid ? (
                  <div style={{ fontSize: 12, color: "var(--mb-semantic-danger)" }}>
                    {schemaCheck.errors.join("; ")}
                  </div>
                ) : null}

                <div className="mb-label">
                  <span>Estimated Export Cost (PAYG)</span>
                  <span className="mb-mono" style={{ color: "var(--mb-accent-cyan)" }}>
                    {exportCredits} cr · {formatIdr(exportIdr)}
                  </span>
                </div>

                <button
                  type="button"
                  className="mb-btn mb-btn-primary mb-btn-lg"
                  style={{ width: "100%", marginTop: 8 }}
                  disabled={submitting || !schemaCheck.valid}
                  onClick={triggerExportMp4}
                >
                  <Film size={14} strokeWidth={1.75} />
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
