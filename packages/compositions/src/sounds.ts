import type {
  SceneDocumentV1,
  SceneSound,
  SceneSpec,
  SoundLayer,
  TransitionKind,
} from "@motivebox/contracts";
import { momentMs } from "./moments.js";
import { playedScenes, shotsOf } from "./motion.js";
import { SOUND_LIBRARY } from "./soundLibrary.js";

/** A sound of the library, as `scripts/dev/sounds/make-library.mjs` describes it. */
export interface LibrarySound {
  id: string;
  /** In `assets/audio/sfx`. */
  file: string;
  group: string;
  name: string;
  name_id: string;
  about: string;
  /** Which recording of the same thing it is. */
  take?: number;
  /** From its start to the instant that belongs on what is seen. */
  hit_ms: number;
  ms: number;
  /** Brings it to the loudness that all others have. */
  gain_db: number;
}

const LIBRARY = new Map(SOUND_LIBRARY.map((sound) => [sound.id, sound]));
/** What the library says about a sound. Nothing for one that was computed for its scene. */
export const librarySound = (id: string): LibrarySound | undefined => LIBRARY.get(id);

/** The level of a sound that nobody set. At 0 it would be as loud as the voice. */
export const SOUND_LEVEL_DB = -10;
/** A sound that falls on a word makes room for it. */
const UNDER_A_WORD_DB = -3;
/** The part of a sound that a word can hide. The rest is mostly its tail. */
const STARTS_MS = 250;
const FADE_MS = 400;
/** A transition starts to sound a little before the picture moves. */
const TRANSITION_LEAD_MS = 180;

const TRANSITION_SOUNDS: Partial<Record<TransitionKind, string>> = {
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

const MOMENT_SOUNDS: Partial<Record<NonNullable<SceneSpec["moment"]>["effect"], string>> = {
  freeze: "impact",
  punch: "impact",
};
/** A sound this close to a moment is already the one for it. */
const SAME_MOMENT_MS = 250;

export interface SoundCue {
  sound: string;
  /** In `assets/audio/sfx`. Absent for a sound that is computed from `layers`. */
  file?: string;
  layers: readonly SoundLayer[];
  at_ms: number;
  /** How much its samples are turned down. */
  level_db: number;
  /** 2 plays it twice as fast and an octave higher. */
  speed: number;
  /** How long it is heard, and the part of that in which it fades out. */
  length_ms: number;
  fade_ms: number;
}

/** What it takes to play a sound at the level that its scene asks for. */
export function soundCue(sound: SceneSound, at_ms = 0, talks = false): SoundCue | null {
  const { level_db = SOUND_LEVEL_DB, speed_pct, length_ms, layers = [] } = sound;
  const known = layers.length > 0 ? undefined : LIBRARY.get(sound.sound);
  if (!known && layers.length === 0) return null;
  const speed = (speed_pct ?? 100) / 100;
  const whole = (known?.ms ?? Math.max(...layers.map((l) => (l.at_ms ?? 0) + l.length_ms))) / speed;
  const cut = length_ms != null && length_ms < whole;
  return {
    sound: sound.sound,
    file: known?.file,
    layers,
    at_ms,
    level_db: level_db + (known?.gain_db ?? 0) + (talks ? UNDER_A_WORD_DB : 0),
    speed,
    length_ms: Math.ceil(cut ? length_ms : whole),
    fade_ms: cut ? Math.min(FADE_MS, length_ms / 2) : 0,
  };
}

/** Everything that is heard besides the voice and the music, in order. */
export function soundCues(doc: SceneDocumentV1): SoundCue[] {
  const last = doc.scenes.length - 1;
  const talks = (from: number) =>
    doc.captions.words.some((word) => word.start_ms < from + STARTS_MS && word.end_ms > from);
  return playedScenes(doc.scenes)
    .flatMap((scene, i) => {
      const end = scene.start_ms + scene.duration_ms;
      const cues: SceneSound[] = (scene.sounds ?? [])
        // A scene that got shorter keeps its sounds, but only plays those it still reaches.
        .filter((s) => (s.at_ms ?? 0) < scene.duration_ms)
        .map((s) => ({ ...s, at_ms: scene.start_ms + (s.at_ms ?? 0) }));
      const hit = scene.moment && !scene.moment.quiet && MOMENT_SOUNDS[scene.moment.effect];
      const reacts = hit ? momentMs(scene, doc.captions.words) : null;
      if (hit && reacts !== null) {
        const at_ms = scene.start_ms + reacts;
        if (!cues.some((cue) => Math.abs((cue.at_ms ?? 0) - at_ms) < SAME_MOMENT_MS)) {
          cues.push({ sound: hit, at_ms });
        }
      }
      const leaving = TRANSITION_SOUNDS[scene.transition_out];
      if (leaving && i < last && !scene.quiet_exit) {
        cues.push({ sound: leaving, at_ms: Math.max(0, end - TRANSITION_LEAD_MS) });
      }
      return cues;
    })
    .flatMap((sound) => soundCue(sound, sound.at_ms, talks(sound.at_ms ?? 0)) ?? [])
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
