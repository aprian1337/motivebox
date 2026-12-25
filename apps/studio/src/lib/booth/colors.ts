import type { StyleTokens } from "@motivebox/contracts";

function brightness(hex: string): number {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  const [r, g, b] = [16, 8, 0].map((shift) => {
    const v = ((value >> shift) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [dark, light] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** The first color that can be read on the ground, or else black or white. */
function readable(ground: string, ...wanted: string[]): string {
  const found = wanted.find((color) => contrast(ground, color) >= 4.5);
  if (found) return found;
  return contrast(ground, "#ffffff") > contrast(ground, "#19171c") ? "#ffffff" : "#19171c";
}

/** The look of the episode, as the colors of the booth. */
export function boothColors(style: StyleTokens): React.CSSProperties {
  const ground = style.surface_color;
  const ink = readable(ground, style.text_primary);
  const mark = [style.brand_accent, style.highlight_accent].find((c) => contrast(ground, c) >= 3);
  return {
    "--booth": ground,
    "--booth-ink": ink,
    "--booth-mark": mark ?? ink,
    "--booth-on-mark": readable(mark ?? ink, ground),
    "--booth-font": style.font_display,
  } as React.CSSProperties;
}
