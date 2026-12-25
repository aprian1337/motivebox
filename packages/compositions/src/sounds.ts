import type { SceneDocumentV1, SceneSpec, SoundEffect, TransitionKind } from "@motivebox/contracts";
import { momentMs } from "./moments.js";
import { shotsOf } from "./motion.js";

/** The files of `assets/audio/sfx`. The Studio and the exporter both take them from here. */
export const SOUND_FILES: Record<SoundEffect, string> = {
  whoosh: "soft-whoosh.wav",
  lift: "lift-whoosh.wav",
  swell: "gentle-crossfade.wav",
  riser: "riser.wav",
  impact: "impact.wav",
  pop: "stat-pop.wav",
  snap: "card-snap.wav",
  tick: "subtle-tick.wav",
  chime: "hook-chime.wav",
  bell: "bell.wav",
  sparkle: "sparkle.wav",
  shutter: "shutter.wav",
  typing: "typing.wav",
  page_turn: "page-turn.wav",
  heartbeat: "heartbeat.wav",
  glitch: "glitch.wav",
};

/** The level of a sound that nobody set. */
export const SOUND_LEVEL_DB = -10;
/** A transition starts to sound a little before the picture moves. */
const TRANSITION_LEAD_MS = 180;

const TRANSITION_SOUNDS: Partial<Record<TransitionKind, SoundEffect>> = {
  soft_wipe_left: "whoosh",
  soft_wipe_up: "lift",
  crossfade: "swell",
};

const MOMENT_SOUNDS: Partial<Record<NonNullable<SceneSpec["moment"]>["effect"], SoundEffect>> = {
  freeze: "impact",
  punch: "impact",
};
/** A sound this close to a moment is already the one for it. */
const SAME_MOMENT_MS = 250;

export interface SoundCue {
  sound: SoundEffect;
  file: string;
  at_ms: number;
  level_db: number;
}

/** Everything that is heard besides the voice and the music, in order. */
export function soundCues(doc: SceneDocumentV1): SoundCue[] {
  const last = doc.scenes.length - 1;
  return doc.scenes
    .flatMap((scene, i) => {
      const end = scene.start_ms + scene.duration_ms;
      const cues = (scene.sounds ?? [])
        // A scene that got shorter keeps its sounds, but only plays those it still reaches.
        .filter((s) => (s.at_ms ?? 0) < scene.duration_ms)
        .map((s) => ({
          sound: s.sound,
          at_ms: scene.start_ms + (s.at_ms ?? 0),
          level_db: s.level_db ?? SOUND_LEVEL_DB,
        }));
      const hit = scene.moment && !scene.moment.quiet && MOMENT_SOUNDS[scene.moment.effect];
      const reacts = hit ? momentMs(scene, doc.captions.words) : null;
      if (hit && reacts !== null) {
        const at_ms = scene.start_ms + reacts;
        if (!cues.some((cue) => Math.abs(cue.at_ms - at_ms) < SAME_MOMENT_MS)) {
          cues.push({ sound: hit, at_ms, level_db: SOUND_LEVEL_DB });
        }
      }
      const leaving = TRANSITION_SOUNDS[scene.transition_out];
      if (leaving && i < last && !scene.quiet_exit) {
        cues.push({
          sound: leaving,
          at_ms: Math.max(0, end - TRANSITION_LEAD_MS),
          level_db: SOUND_LEVEL_DB,
        });
      }
      return cues;
    })
    .map((cue) => ({ ...cue, file: SOUND_FILES[cue.sound] }))
    .sort((a, b) => a.at_ms - b.at_ms);
}

/** Whether a scene shows something that was taken with a camera, which a footage look can color. */
export const hasFootage = (doc: SceneDocumentV1): boolean =>
  doc.scenes.some((scene) => shotsOf(scene).some((shot) => shot.filmed));
