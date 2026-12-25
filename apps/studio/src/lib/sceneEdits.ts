import { shotsOf } from "@motivebox/compositions";
import type { BackgroundClip, SceneDocumentV1, SceneSpec } from "@motivebox/contracts";
import { validateSceneDocumentV1 } from "@motivebox/contracts";

export const MAX_SCENES = 240;
export const MIN_SCENE_MS = 500;
export const MAX_SHOTS = 5;
/** How far the scenes may run past or short of the narration before an export is refused. */
const DRIFT_LIMIT_MS = 250;

export interface SceneEdit {
  document: SceneDocumentV1;
  selectedId: string;
}

export function withScenes(document: SceneDocumentV1, scenes: SceneSpec[]): SceneDocumentV1 {
  let cursor = 0;
  const placed = scenes.map((scene) => {
    // A scene that stays as it is keeps its identity, so nothing about it is drawn again.
    const next = scene.start_ms === cursor ? scene : { ...scene, start_ms: cursor };
    cursor += Math.max(MIN_SCENE_MS, scene.duration_ms);
    return next;
  });
  return { ...document, scenes: placed as [SceneSpec, ...SceneSpec[]] };
}

function nextSceneId(scenes: SceneSpec[]): string {
  const used = new Set(scenes.map((s) => s.scene_id));
  let counter = scenes.length + 1;
  const id = () => `sc_${String(counter).padStart(2, "0")}`;
  while (used.has(id())) counter += 1;
  return id();
}

export function patchScene(
  document: SceneDocumentV1,
  index: number,
  patch: Partial<SceneSpec>
): SceneDocumentV1 {
  return withScenes(
    document,
    document.scenes.map((scene, i) => (i === index ? { ...scene, ...patch } : scene))
  );
}

const shotsPatch = ([first, ...rest]: BackgroundClip[]): Partial<SceneSpec> => ({
  background_clip: first,
  more_shots: rest.length > 0 ? rest : undefined,
});

/** Puts a clip or photo in place of a shot, or after the last one. */
export function placeShot(
  scene: SceneSpec,
  index: number,
  shot: BackgroundClip
): Partial<SceneSpec> {
  const shots = shotsOf(scene);
  shots.splice(index, 1, shot);
  return {
    ...shotsPatch(shots),
    // A photo that does not move looks like a mistake in a video.
    ...(shot.still && scene.camera_motion === "static" ? { camera_motion: "slow_push_in" } : {}),
  };
}

export const removeShot = (scene: SceneSpec, index: number): Partial<SceneSpec> =>
  shotsPatch(shotsOf(scene).filter((_, i) => i !== index));

export function moveScene(document: SceneDocumentV1, index: number, delta: -1 | 1): SceneEdit {
  const scenes = [...document.scenes];
  const [moved] = scenes.splice(index, 1);
  scenes.splice(index + delta, 0, moved);
  return { document: withScenes(document, scenes), selectedId: moved.scene_id };
}

export function duplicateScene(document: SceneDocumentV1, index: number): SceneEdit {
  const copy = {
    ...document.scenes[index],
    scene_id: nextSceneId(document.scenes),
    chapter: undefined,
  };
  const scenes = [...document.scenes];
  scenes.splice(index + 1, 0, copy);
  return { document: withScenes(document, scenes), selectedId: copy.scene_id };
}

/** Where a split at the playhead lands, or the middle when the playhead is outside the scene. */
export function splitOffset(scene: SceneSpec, playheadMs: number): number {
  const offset = Math.round(playheadMs - scene.start_ms);
  return offset >= MIN_SCENE_MS && offset <= scene.duration_ms - MIN_SCENE_MS
    ? offset
    : Math.round(scene.duration_ms / 2);
}

/** Several shots are shared out. A single clip goes on where the first half stops. */
function splitShots(scene: SceneSpec, offsetMs: number): [Partial<SceneSpec>, Partial<SceneSpec>] {
  const shots = shotsOf(scene);
  if (shots.length > 1) {
    const cut = Math.round((shots.length * offsetMs) / scene.duration_ms);
    const first = Math.max(1, Math.min(shots.length - 1, cut));
    return [shotsPatch(shots.slice(0, first)), shotsPatch(shots.slice(first))];
  }
  const [clip] = shots;
  const start = Math.round((clip?.start_ms ?? 0) + offsetMs);
  const goesOn = clip?.filmed && !clip.still && start + 500 <= clip.duration_ms;
  return [{}, goesOn ? { background_clip: { ...clip, start_ms: start } } : {}];
}

/** Cuts a scene in two. Each half keeps the words spoken during it. */
export function splitScene(document: SceneDocumentV1, index: number, offsetMs: number): SceneEdit {
  const source = document.scenes[index];
  const words = source.narration_segment.split(/\s+/);
  const cutAt = Math.max(1, Math.round((words.length * offsetMs) / source.duration_ms));
  const [firstShots, secondShots] = splitShots(source, offsetMs);
  const sounds = source.sounds ?? [];
  const second: SceneSpec = {
    ...source,
    ...secondShots,
    sounds: sounds
      .filter(({ at_ms = 0 }) => at_ms >= offsetMs)
      .map((s) => ({ ...s, at_ms: (s.at_ms ?? 0) - offsetMs })),
    scene_id: nextSceneId(document.scenes),
    chapter: undefined,
    duration_ms: source.duration_ms - offsetMs,
    narration_segment: words.slice(cutAt).join(" ") || source.narration_segment,
  };
  const scenes = [...document.scenes];
  scenes.splice(
    index,
    1,
    {
      ...source,
      ...firstShots,
      sounds: sounds.filter(({ at_ms = 0 }) => at_ms < offsetMs),
      duration_ms: offsetMs,
      narration_segment: words.slice(0, cutAt).join(" "),
      transition_out: "cut",
    },
    second
  );
  return { document: withScenes(document, scenes), selectedId: second.scene_id };
}

export function deleteScene(document: SceneDocumentV1, index: number): SceneEdit {
  const { chapter } = document.scenes[index];
  const scenes = document.scenes.filter((_, i) => i !== index);
  // The chapter goes on with its next scene.
  if (chapter && scenes[index] && !scenes[index].chapter) {
    scenes[index] = { ...scenes[index], chapter };
  }
  return {
    document: withScenes(document, scenes),
    selectedId: scenes[Math.min(index, scenes.length - 1)].scene_id,
  };
}

export function addScene(document: SceneDocumentV1): SceneEdit {
  const scene: SceneSpec = {
    scene_id: nextSceneId(document.scenes),
    template: "illustrated_pan",
    start_ms: 0,
    duration_ms: 3000,
    narration_segment: "New scene",
    visual_prompt: "Describe what should be drawn here",
    background_asset_id: null,
    character_layer: null,
    overlay: { headline: "New scene", stat_value: null, badge: null },
    camera_motion: "slow_push_in",
    transition_out: "crossfade",
  };
  return {
    document: withScenes(document, [...document.scenes, scene]),
    selectedId: scene.scene_id,
  };
}

/** Moves the cut between two scenes. The video keeps its length, so it stays in step. */
export function moveCut(
  document: SceneDocumentV1,
  index: number,
  deltaMs: number
): SceneDocumentV1 {
  const [left, right] = [document.scenes[index], document.scenes[index + 1]];
  const delta = Math.round(
    Math.max(MIN_SCENE_MS - left.duration_ms, Math.min(right.duration_ms - MIN_SCENE_MS, deltaMs))
  );
  return withScenes(
    document,
    document.scenes.map((scene, i) =>
      i === index
        ? { ...scene, duration_ms: scene.duration_ms + delta }
        : i === index + 1
          ? { ...scene, duration_ms: scene.duration_ms - delta }
          : scene
    )
  );
}

export function totalMs(document: SceneDocumentV1): number {
  return document.scenes.reduce((sum, scene) => sum + scene.duration_ms, 0);
}

/** How much longer the scenes are than the narration. Zero while the difference is inaudible. */
export function narrationDrift(document: SceneDocumentV1, narrationMs: number | undefined): number {
  const target = narrationMs ?? document.captions.words.at(-1)?.end_ms ?? totalMs(document);
  const drift = totalMs(document) - target;
  return Math.abs(drift) <= DRIFT_LIMIT_MS ? 0 : drift;
}

/** Ends the scenes with the narration: by the last scene when it can absorb it, else by all. */
export function fitToNarration(document: SceneDocumentV1, drift: number): SceneDocumentV1 {
  const last = document.scenes.length - 1;
  const lastMs = document.scenes[last].duration_ms - drift;
  if (lastMs >= MIN_SCENE_MS && lastMs <= 30_000) {
    return patchScene(document, last, { duration_ms: lastMs });
  }
  const target = totalMs(document) - drift;
  const scale = target / totalMs(document);
  let used = 0;
  return withScenes(
    document,
    document.scenes.map((scene, i) => {
      const duration_ms =
        i === last
          ? Math.max(MIN_SCENE_MS, target - used)
          : Math.max(MIN_SCENE_MS, Math.round(scene.duration_ms * scale));
      used += duration_ms;
      return { ...scene, duration_ms };
    })
  );
}

export function exportBlocker(
  document: SceneDocumentV1,
  narrationMs: number | undefined
): string | null {
  const check = validateSceneDocumentV1(document);
  if (!check.valid) return `A scene is incomplete: ${check.errors[0]}`;
  return narrationDrift(document, narrationMs) === 0
    ? null
    : "The scenes and the narration end at different times. Use Match them on the timeline first.";
}
