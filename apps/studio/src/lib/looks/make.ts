import type { StyleTokens } from "@motivebox/contracts";

/** What a look is made of or where it comes from, to find one among many. */
export type LookGroup =
  | "drawn"
  | "print"
  | "craft"
  | "painted"
  | "screen"
  | "film"
  | "charts"
  | "heritage";

export interface Look {
  /** Also the name of its picture in `public/looks`. */
  id: string;
  name: string;
  group: LookGroup;
  tokens: StyleTokens;
}

const variable = (name: string, kind = "sans-serif") => `'${name} Variable', '${name}', ${kind}`;

/** Every font here has to be loaded in `packages/compositions/src/fonts.ts`. */
export const FONTS = {
  geist: variable("Geist"),
  inter: variable("Inter"),
  bricolage: variable("Bricolage Grotesque"),
  instrument: variable("Instrument Sans"),
  space: variable("Space Grotesk"),
  manrope: variable("Manrope"),
  dm: variable("DM Sans"),
  anton: "'Anton', sans-serif",
  caveat: variable("Caveat", "cursive"),
  nunito: variable("Nunito"),
  syne: variable("Syne"),
  playfair: variable("Playfair Display", "serif"),
  fraunces: variable("Fraunces", "serif"),
  jetbrains: variable("JetBrains Mono", "monospace"),
  baloo: variable("Baloo 2"),
  archivo: variable("Archivo"),
  oswald: variable("Oswald"),
  ibm: variable("IBM Plex Sans"),
  cinzel: variable("Cinzel", "serif"),
  cormorant: variable("Cormorant", "serif"),
  orbitron: variable("Orbitron"),
  pixel: "'Press Start 2P', monospace",
  blackletter: "'Pirata One', serif",
  typewriter: "'Special Elite', monospace",
  comic: "'Bangers', sans-serif",
  limelight: "'Limelight', sans-serif",
  slab: "'Alfa Slab One', serif",
  rye: "'Rye', serif",
  marker: "'Permanent Marker', cursive",
  righteous: "'Righteous', sans-serif",
  shrikhand: "'Shrikhand', serif",
} as const;

type Font = keyof typeof FONTS;

/** `colors` are the background, the accent, the highlight and the text. */
export const looksOf =
  (group: LookGroup) =>
  (
    id: string,
    name: string,
    preset: StyleTokens["preset"],
    colors: [string, string, string, string],
    fonts: [Font, Font],
    backdrop: NonNullable<StyleTokens["backdrop"]>,
    texture: NonNullable<StyleTokens["texture"]>,
    art: string
  ): Look => ({
    id,
    name,
    group,
    tokens: {
      preset,
      surface_color: colors[0],
      brand_accent: colors[1],
      highlight_accent: colors[2],
      text_primary: colors[3],
      font_display: FONTS[fonts[0]],
      font_body: FONTS[fonts[1]],
      backdrop,
      texture,
      art,
    },
  });
