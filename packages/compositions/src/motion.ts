import type {
  BackgroundClip,
  CameraMotion,
  SceneDocumentV1,
  SceneSpec,
  StyleTokens,
  TransitionKind,
  WordCue,
} from "@motivebox/contracts";

export function msToFrames(ms: number, fps: number): number {
  return Math.max(1, Math.round((Math.max(0, ms) / 1000) * fps));
}

export function msToStartFrame(ms: number, fps: number): number {
  return Math.max(0, Math.round((Math.max(0, ms) / 1000) * fps));
}

/**
 * Computes exact total frame count for a SceneDocumentV1 from the furthest scene end timestamp.
 */
export function calculateDurationInFrames(doc: SceneDocumentV1): number {
  const fps = Math.max(1, doc.canvas.fps);
  const maxEndMs = doc.scenes.reduce((acc, scene) => {
    const end = scene.start_ms + scene.duration_ms;
    return end > acc ? end : acc;
  }, 0);
  return Math.max(1, msToFrames(maxEndMs, fps));
}

/**
 * Computes deterministic CSS transform for scene camera motions (0 <= progress <= 1).
 * Only 2D: a 3D transform gives the canvas and all above it their own full-size GPU layers, about
 * 75 MB each on a phone, and Safari kills the page after a few.
 */
export function resolveCameraTransform(motion: CameraMotion, progress: number): string {
  const t = Math.min(1, Math.max(0, progress));
  switch (motion) {
    case "static":
      return "scale(1) translate(0%, 0%)";
    case "slow_push_in": {
      const scale = 1 + 0.08 * t;
      return `scale(${scale.toFixed(4)}) translate(0%, 0%)`;
    }
    case "slow_pull_out": {
      const scale = 1.08 - 0.08 * t;
      return `scale(${scale.toFixed(4)}) translate(0%, 0%)`;
    }
    case "pan_left": {
      const tx = 2.5 - 5.0 * t;
      return `scale(1.08) translate(${tx.toFixed(3)}%, 0%)`;
    }
    case "pan_right": {
      const tx = -2.5 + 5.0 * t;
      return `scale(1.08) translate(${tx.toFixed(3)}%, 0%)`;
    }
  }
}

/** How long a scene stays on top of the next one while it leaves. */
export function transitionFrames(scene: SceneSpec, fps: number): number {
  return Math.round(fps * TRANSITION_SECONDS[scene.transition_out]);
}

const TRANSITION_SECONDS: Record<TransitionKind, number> = {
  cut: 0,
  crossfade: 0.4,
  soft_wipe_left: 0.4,
  soft_wipe_up: 0.4,
  slide_left: 0.45,
  slide_up: 0.45,
  zoom_through: 0.45,
  whip: 0.3,
  iris: 0.5,
  flash: 0.35,
  defocus: 0.5,
  film_burn: 0.7,
};

/** Whether the code of a scene draws how it takes over from the one before it. */
export const entersByItself = (scene?: SceneSpec): boolean =>
  /\bbefore\s*\(/.test(scene?.custom?.code ?? "");

/** The scenes as they play: one that enters by itself needs no transition before it. */
export function playedScenes(scenes: readonly SceneSpec[]): SceneSpec[] {
  return scenes.map((scene, i) =>
    scene.transition_out !== "cut" && entersByItself(scenes[i + 1])
      ? { ...scene, transition_out: "cut" }
      : scene
  );
}

/** Blends two `#RRGGBB` colours; `amount` 0 returns `from`, 1 returns `to`. */
export function mixHex(from: string, to: string, amount: number): string {
  const parse = (hex: string) =>
    /^#[0-9a-fA-F]{6}$/.test(hex)
      ? [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
      : null;
  const a = parse(from);
  const b = parse(to);
  if (!a || !b) return from;
  return `#${a
    .map((v, i) =>
      Math.round(v + (b[i] - v) * amount)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
}

export interface ActiveCaptionWindow {
  words: WordCue[];
  activeIndex: number;
}

function endsSentence(word: string): boolean {
  return /[.!?\u2026]["')\]]?$/.test(word.trim());
}

/**
 * Groups caption WordCues into readable lines (default 4 words per line) and resolves
 * the currently visible line plus active word index at `currentMs`.
 */
export function resolveActiveCaptionWindow(
  words: readonly WordCue[],
  currentMs: number,
  maxWordsPerLine = 4
): ActiveCaptionWindow | null {
  if (words.length === 0) {
    return null;
  }

  const chunkSize = Math.max(1, maxWordsPerLine);
  let activeWordIdx = -1;

  for (let i = 0; i < words.length; i += 1) {
    const cue = words[i];
    if (currentMs >= cue.start_ms && currentMs <= cue.end_ms) {
      activeWordIdx = i;
      break;
    }
    if (currentMs > cue.end_ms) {
      const next = words[i + 1];
      if (next && currentMs < next.start_ms && next.start_ms - cue.end_ms <= 350) {
        activeWordIdx = i;
        break;
      }
    }
  }

  if (activeWordIdx === -1) {
    return null;
  }

  // Lines restart after a sentence ends, so one never mixes the end of a thought with the next.
  // Two people never share one either.
  const goesOn = (i: number) =>
    !endsSentence(words[i - 1].word) && words[i - 1].speaker === words[i].speaker;
  let sentenceStart = activeWordIdx;
  while (sentenceStart > 0 && goesOn(sentenceStart)) sentenceStart -= 1;
  const chunkStart =
    sentenceStart + Math.floor((activeWordIdx - sentenceStart) / chunkSize) * chunkSize;
  let chunkEnd = chunkStart + 1;
  while (chunkEnd < words.length && chunkEnd < chunkStart + chunkSize && goesOn(chunkEnd)) {
    chunkEnd += 1;
  }
  const slice = words.slice(chunkStart, chunkEnd);
  return {
    words: slice,
    activeIndex: activeWordIdx - chunkStart,
  };
}

export interface ParsedStatValue {
  prefix: string;
  targetNumber: number | null;
  decimals: number;
  suffix: string;
  raw: string;
}

/**
 * Parses editorial callout values like "Rp 18.000", "85%", "3.5x", or "72 jam"
 * so KineticStatCallout can animate the numeric portion cleanly.
 */
export function parseStatValue(raw: string): ParsedStatValue {
  const match = raw.match(/^(.*?)(\d+(?:[.,]\d+)?)(.*)$/);
  if (!match) {
    return { prefix: "", targetNumber: null, decimals: 0, suffix: "", raw };
  }
  const [, prefix, numText, suffix] = match;
  // Treat thousands-separator dots like "18.000" (3 digits after dot) as integers.
  const isThousandsDot = /^\d+\.\d{3}$/.test(numText);
  const normalized = isThousandsDot ? numText.replace(/\./g, "") : numText.replace(",", ".");
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) {
    return { prefix: "", targetNumber: null, decimals: 0, suffix: "", raw };
  }
  const decimalPart = !isThousandsDot && normalized.includes(".") ? normalized.split(".")[1] : "";
  return {
    prefix,
    targetNumber: parsed,
    decimals: decimalPart.length,
    suffix,
    raw,
  };
}

export function formatAnimatedStat(parsed: ParsedStatValue, progress: number): string {
  if (parsed.targetNumber === null) {
    return parsed.raw;
  }
  const t = Math.min(1, Math.max(0, progress));
  const current = parsed.targetNumber * t;
  const formatted =
    parsed.decimals > 0
      ? current.toFixed(parsed.decimals)
      : Math.round(current).toLocaleString("id-ID");
  return `${parsed.prefix}${formatted}${parsed.suffix}`;
}

export function splitComparisonPair(scene: SceneSpec): { left: string; right: string } {
  const headline = scene.overlay?.headline?.trim() ?? "";
  for (const sep of [" vs ", " VS ", " | ", " / "]) {
    if (headline.includes(sep)) {
      const [left, right] = headline.split(sep, 2);
      return { left: left.trim(), right: right.trim() };
    }
  }
  return {
    left: headline || scene.narration_segment,
    right: scene.overlay?.stat_value?.trim() ?? "",
  };
}

function hexToRelativeLuminance(hex: string): number | null {
  const cleaned = hex.trim().replace(/^#/, "");
  const normalized =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : cleaned;

  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return null;
  }

  const r = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const g = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const b = Number.parseInt(normalized.slice(4, 6), 16) / 255;

  const linearize = (channel: number): number =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * Computes WCAG 2.1 contrast ratio (1.0 .. 21.0) between two hex colors.
 */
export function calculateWcagContrast(fgHex: string, bgHex: string): number {
  const l1 = hexToRelativeLuminance(fgHex);
  const l2 = hexToRelativeLuminance(bgHex);
  if (l1 === null || l2 === null) {
    return 1;
  }
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Selects high-contrast ink ("#07121C" dark ink or "#FFFFFF" white) for any hex fill
 * using WCAG 2.1 sRGB relative luminance. Keeps bright accents like Motive Cerulean
 * (#3DA9F4) at AAA contrast (7.35:1) while preserving white text on deep fills (#0B6BB0).
 */
export function getReadableInk(hex: string): "#07121C" | "#FFFFFF" {
  const relLuminance = hexToRelativeLuminance(hex);
  if (relLuminance === null) {
    return "#FFFFFF";
  }
  return relLuminance > 0.3 ? "#07121C" : "#FFFFFF";
}

/**
 * Returns true if the scene active at `currentMs` explicitly sets `hide_captions: true`.
 */
export function isCaptionsHiddenAtMs(scenes: readonly SceneSpec[], currentMs: number): boolean {
  for (const scene of scenes) {
    if (currentMs >= scene.start_ms && currentMs < scene.start_ms + scene.duration_ms) {
      return Boolean(scene.hide_captions);
    }
  }
  return false;
}

/** Everything that plays behind a scene, in order. */
export function shotsOf(
  scene: Pick<SceneSpec, "background_clip" | "more_shots">
): BackgroundClip[] {
  return scene.background_clip ? [scene.background_clip, ...(scene.more_shots ?? [])] : [];
}

/** Where shot `index` of `count` starts when they share `total` evenly, in the unit of `total`. */
export const shotStart = (total: number, count: number, index: number): number =>
  Math.round((total * index) / count);

/** Whether the type of a scene stands on camera footage. */
export const isOnFootage = (scene: SceneSpec | undefined): boolean =>
  Boolean(scene?.background_clip?.filmed && !scene.custom && !scene.framed);

/** Moves a color toward `toward` until it can be read on `surface`. */
export function readableOn(color: string, surface: string, toward: string): string {
  for (let amount = 0; amount < 1; amount += 0.1) {
    const mixed = amount === 0 ? color : mixHex(color, toward, amount);
    if (calculateWcagContrast(mixed, surface) >= 3) return mixed;
  }
  return toward;
}

/** Background and text change places. The accents move only as far as the new background needs. */
function invertTokens(tokens: StyleTokens): StyleTokens {
  const surface = tokens.text_primary;
  const ink = tokens.surface_color;
  return {
    ...tokens,
    surface_color: surface,
    text_primary: ink,
    brand_accent: readableOn(tokens.brand_accent, surface, ink),
    highlight_accent: readableOn(tokens.highlight_accent, surface, ink),
  };
}

/**
 * The colors of a scene. Type on camera footage is white over a dark shade, because no palette is
 * readable on every picture. The accent stays, so the scene still belongs to the episode. A framed
 * picture has no type on it.
 */
export function sceneTokens(scene: SceneSpec | undefined, styleTokens: StyleTokens): StyleTokens {
  if (!isOnFootage(scene)) return scene?.inverted ? invertTokens(styleTokens) : styleTokens;
  const [surface, ink] = ["#0B0C0E", "#FFFFFF"];
  return {
    ...styleTokens,
    surface_color: surface,
    text_primary: ink,
    highlight_accent: readableOn(styleTokens.highlight_accent, surface, ink),
  };
}

/**
 * Converts a BGM sidechain ducking target in dB (e.g. -22 dB) into a safe linear preview volume
 * for `@remotion/player` live BGM auditioning.
 */
export function bgmDuckDbToPreviewVolume(bgmDuckDb: number): number {
  const linear = 10 ** (bgmDuckDb / 20);
  return Math.min(0.6, Math.max(0.03, Number(linear.toFixed(4))));
}
