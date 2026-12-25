import type { SceneDocumentV1, SceneSpec, SoundEffect, TransitionKind } from "@motivebox/contracts";
import { momentMs } from "./moments.js";
import { playedScenes, shotsOf } from "./motion.js";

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
  thump: "thump.wav",
  flatline: "flatline.wav",
  drop: "drop.wav",
  rumble: "rumble.wav",
  bubbles: "bubbles.wav",
  wind: "wind.wav",
  zap: "zap.wav",
  blip: "blip.wav",
  buzz: "buzz.wav",
  rewind: "rewind.wav",
  swish: "swish.wav",
  clock: "clock.wav",
};

/** The level of a sound that nobody set. */
export const SOUND_LEVEL_DB = -10;
/** A transition starts to sound a little before the picture moves. */
const TRANSITION_LEAD_MS = 180;

const TRANSITION_SOUNDS: Partial<Record<TransitionKind, SoundEffect>> = {
  soft_wipe_left: "whoosh",
  soft_wipe_up: "lift",
  crossfade: "swell",
  slide_left: "whoosh",
  slide_up: "lift",
  zoom_through: "drop",
  whip: "swish",
  iris: "snap",
  flash: "shutter",
  defocus: "swell",
  film_burn: "wind",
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
  return playedScenes(doc.scenes)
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

export interface Stretch {
  from_ms: number;
  to_ms: number;
}

/** Where the music stops, in order. */
export const silencesOf = (doc: SceneDocumentV1): Stretch[] =>
  doc.scenes.flatMap(({ start_ms, duration_ms, silence }) =>
    silence && silence.at_ms < duration_ms
      ? [{ from_ms: start_ms + silence.at_ms, to_ms: start_ms + silence.at_ms + silence.for_ms }]
      : []
  );

/** It stops at once and comes back softly. */
export const MUSIC_STOPS_MS = 60;
export const MUSIC_RETURNS_MS = 500;

/** How much of the music is heard, from 0 to 1. */
export function musicAt(silences: readonly Stretch[], ms: number): number {
  return silences.reduce((level, { from_ms, to_ms }) => {
    if (ms < from_ms || ms > to_ms + MUSIC_RETURNS_MS) return level;
    const going = 1 - (ms - from_ms) / MUSIC_STOPS_MS;
    const coming = (ms - to_ms) / MUSIC_RETURNS_MS;
    return Math.min(level, Math.max(0, going, coming));
  }, 1);
}
