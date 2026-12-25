export interface BgmTrackItem {
  assetId: string;
  catalogId: string;
  title: string;
  mood: string;
  url: string;
  durationSec: number;
}

/** The sound effects of `assets/audio/sfx`, copied here by `scripts/dev/make-sounds.mjs`. */
export const SOUNDS_URL = "/audio/sfx";

/**
 * Bundled CC0-1.0 background music loops matching assets/audio/catalog.json.
 * Deterministic UUIDs keep local Preview Mode and server exports aligned.
 */
export const CC0_BGM_TRACKS: BgmTrackItem[] = [
  {
    assetId: "01950100-0000-7000-8000-000000000011",
    catalogId: "bgm_editorial_warm",
    title: "Editorial Warmth",
    mood: "Explainer",
    url: "/audio/bgm/editorial-warm.mp3",
    durationSec: 137,
  },
  {
    assetId: "01950100-0000-7000-8000-000000000012",
    catalogId: "bgm_curious_pulse",
    title: "Curious Pulse",
    mood: "Science",
    url: "/audio/bgm/curious-pulse.mp3",
    durationSec: 129,
  },
  {
    assetId: "01950100-0000-7000-8000-000000000013",
    catalogId: "bgm_midnight_focus",
    title: "Midnight Focus",
    mood: "Documentary",
    url: "/audio/bgm/midnight-focus.mp3",
    durationSec: 133,
  },
  {
    assetId: "01950100-0000-7000-8000-000000000014",
    catalogId: "bgm_bright_clarity",
    title: "Bright Clarity",
    mood: "Educational",
    url: "/audio/bgm/bright-clarity.mp3",
    durationSec: 120,
  },
  {
    assetId: "01950100-0000-7000-8000-000000000015",
    catalogId: "bgm_calm_horizon",
    title: "Calm Horizon",
    mood: "Storytelling",
    url: "/audio/bgm/calm-horizon.mp3",
    durationSec: 116,
  },
  {
    assetId: "01950100-0000-7000-8000-000000000016",
    catalogId: "bgm_subtle_tension",
    title: "Subtle Tension",
    mood: "Mystery",
    url: "/audio/bgm/subtle-tension.mp3",
    durationSec: 123,
  },
];

export const DEFAULT_BGM_ASSET_URLS: Record<string, string> = Object.fromEntries(
  CC0_BGM_TRACKS.map((track) => [track.assetId, track.url])
);
