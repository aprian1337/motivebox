import type { SceneTemplate } from "@motivebox/contracts";

/** Layouts with room for generated artwork. The others are set in type alone. */
const TEMPLATES_WITH_ART: ReadonlySet<SceneTemplate> = new Set<SceneTemplate>([
  "hook_title_card",
  "character_explain",
  "kinetic_stat_callout",
  "illustrated_pan",
  "outro_cta",
  "motion_canvas",
]);

export function templateUsesArt(template: SceneTemplate): boolean {
  return TEMPLATES_WITH_ART.has(template);
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Stage {
  vertical: boolean;
  /** Everything that must stay clear of platform buttons and of the captions. */
  safe: Box;
}

export function resolveStage(width: number, height: number): Stage {
  const vertical = height > width;
  const inset = vertical
    ? { x: 0.074, top: 0.102, bottom: 0.295 }
    : { x: 0.058, top: 0.092, bottom: 0.205 };
  return {
    vertical,
    safe: {
      left: Math.round(width * inset.x),
      top: Math.round(height * inset.top),
      width: Math.round(width * (1 - inset.x * 2)),
      height: Math.round(height * (1 - inset.top - inset.bottom)),
    },
  };
}

/** Above the captions of an upright episode, which take up to two lines. */
const PICTURE_END = 0.695;

/**
 * Where a framed picture goes: under the type, which is `textHeight` high, and above the captions.
 * Without type it stands a little higher than the middle.
 */
export function framedPicture(width: number, height: number, textHeight: number): Box {
  const { safe } = resolveStage(width, height);
  const inset = Math.round(width * 0.034);
  const top = Math.round(textHeight > 0 ? safe.top + textHeight + height * 0.026 : height * 0.13);
  return {
    left: inset,
    top,
    width: width - 2 * inset,
    height: Math.round(height * PICTURE_END) - top,
  };
}

/** Approximate advance width per character, in em, for the bundled sans faces at weight 600. */
function charWidth(ch: string): number {
  if (/[ilI1.,:;'!|]/.test(ch)) return 0.28;
  if (/[fjrt()\s-]/.test(ch)) return 0.36;
  if (/[mwMW%@]/.test(ch)) return 0.86;
  if (/[A-Z0-9]/.test(ch)) return 0.64;
  return 0.54;
}

function textWidth(text: string): number {
  let sum = 0;
  for (const ch of text) sum += charWidth(ch);
  return sum;
}

export function countLines(text: string, fontSize: number, maxWidth: number): number {
  const words = text.trim().split(/\s+/);
  let lines = 1;
  let used = 0;
  for (const word of words) {
    const w = textWidth(word) * fontSize;
    const gap = used > 0 ? 0.28 * fontSize : 0;
    if (used > 0 && used + gap + w > maxWidth) {
      lines += 1;
      used = w;
    } else {
      used += gap + w;
    }
  }
  return lines;
}

/**
 * Largest size at which `text` fits, estimated without a DOM so that preview and export always
 * agree. Never goes below `min`, even if the text is too long for the box.
 */
export function fitFontSize(
  text: string,
  box: { width: number; height: number },
  { min, max, lineHeight = 1.04 }: { min: number; max: number; lineHeight?: number }
): number {
  const longest = Math.max(...text.trim().split(/\s+/).map(textWidth), 0.1);
  for (let size = max; size > min; size -= 4) {
    if (longest * size > box.width) continue;
    if (countLines(text, size, box.width) * size * lineHeight <= box.height) return size;
  }
  return min;
}
