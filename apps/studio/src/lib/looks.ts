import type { StyleTokens } from "@motivebox/contracts";
import { t } from "./i18n.js";

export interface Look {
  name: string;
  tokens: StyleTokens;
}

const GEIST = "'Geist Variable', 'Geist', sans-serif";
const INTER = "'Inter Variable', 'Inter', sans-serif";
const BRICOLAGE = "'Bricolage Grotesque Variable', 'Bricolage Grotesque', sans-serif";
const INSTRUMENT = "'Instrument Sans Variable', 'Instrument Sans', sans-serif";
const SPACE = "'Space Grotesk Variable', 'Space Grotesk', sans-serif";
const MANROPE = "'Manrope Variable', 'Manrope', sans-serif";
const ANTON = "'Anton', sans-serif";
const CAVEAT = "'Caveat Variable', 'Caveat', cursive";
const NUNITO = "'Nunito Variable', 'Nunito', sans-serif";
const SYNE = "'Syne Variable', 'Syne', sans-serif";
const PLAYFAIR = "'Playfair Display Variable', 'Playfair Display', serif";
const FRAUNCES = "'Fraunces Variable', 'Fraunces', serif";
const JETBRAINS = "'JetBrains Mono Variable', 'JetBrains Mono', monospace";
const BALOO = "'Baloo 2 Variable', 'Baloo 2', sans-serif";
const ARCHIVO = "'Archivo Variable', 'Archivo', sans-serif";
const OSWALD = "'Oswald Variable', 'Oswald', sans-serif";
const IBM = "'IBM Plex Sans Variable', 'IBM Plex Sans', sans-serif";

/** Starting points for the look of a channel, in Studio and on the home page. */
export const LOOKS: Look[] = [
  {
    name: t("Late night"),
    tokens: {
      preset: "editorial_2d",
      surface_color: "#0C0E12",
      brand_accent: "#3DA9F4",
      highlight_accent: "#3DC2E6",
      text_primary: "#EEF2F6",
      font_display: INSTRUMENT,
      font_body: GEIST,
    },
  },
  {
    name: t("Paper cut"),
    tokens: {
      preset: "paper_cutout",
      surface_color: "#F6D7C3",
      brand_accent: "#C2361D",
      highlight_accent: "#1F5C46",
      text_primary: "#2A1510",
      font_display: BRICOLAGE,
      font_body: GEIST,
    },
  },
  {
    name: t("Blueprint"),
    tokens: {
      preset: "clean_motion_graphics",
      surface_color: "#2457E6",
      brand_accent: "#FFD84D",
      highlight_accent: "#FFFFFF",
      text_primary: "#FFFFFF",
      font_display: SPACE,
      font_body: INTER,
    },
  },
  {
    name: t("Golden hour"),
    tokens: {
      preset: "cinematic_illustration",
      surface_color: "#2B1233",
      brand_accent: "#FF9A3D",
      highlight_accent: "#FF6DA6",
      text_primary: "#FFF1E3",
      font_display: MANROPE,
      font_body: GEIST,
    },
  },
  {
    name: t("Old comic"),
    tokens: {
      preset: "editorial_2d",
      surface_color: "#FFF0C9",
      brand_accent: "#E4312B",
      highlight_accent: "#1B66C9",
      text_primary: "#17130F",
      font_display: ANTON,
      font_body: INTER,
      backdrop: "rays",
      texture: "halftone",
      art: "Thick black outlines of uneven width, flat primary colors, dots of print for shade, bursts and speed lines when something happens. Nothing soft, no gradients.",
    },
  },
  {
    name: t("Chalkboard"),
    tokens: {
      preset: "editorial_2d",
      surface_color: "#1F2E2A",
      brand_accent: "#FFE27A",
      highlight_accent: "#8FE3C0",
      text_primary: "#F4F6EE",
      font_display: CAVEAT,
      font_body: NUNITO,
      backdrop: "plain",
      texture: "dust",
      art: "Everything is drawn by hand in chalk: lines draw themselves, slightly shaky, with a dusty edge. Fills are loose hatching. Arrows, circles and underlines like a teacher makes.",
    },
  },
  {
    name: t("Deep sea"),
    tokens: {
      preset: "cinematic_illustration",
      surface_color: "#04131F",
      brand_accent: "#2AD4C5",
      highlight_accent: "#FFB25E",
      text_primary: "#E8F6F8",
      font_display: MANROPE,
      font_body: GEIST,
      backdrop: "beams",
      texture: "dust",
      art: "Soft volumes that glow in dark water, light from above in beams, small floating dust, slow movement. Shapes have a lit edge and a dark one.",
    },
  },
  {
    name: t("Neon city"),
    tokens: {
      preset: "clean_motion_graphics",
      surface_color: "#0B0620",
      brand_accent: "#FF3DBB",
      highlight_accent: "#2CF3F0",
      text_primary: "#F6EDFF",
      font_display: SYNE,
      font_body: GEIST,
      backdrop: "grid",
      texture: "scanlines",
      art: "Glowing tubes of light on black, reflections on a wet floor, thin lines with a strong glow, hard cuts and flicker.",
    },
  },
  {
    name: t("Old documentary"),
    tokens: {
      preset: "cinematic_illustration",
      surface_color: "#15120E",
      brand_accent: "#D8A24A",
      highlight_accent: "#B7562F",
      text_primary: "#F1E7D3",
      font_display: PLAYFAIR,
      font_body: INTER,
      backdrop: "horizon",
      texture: "grain",
      art: "Calm and serious like an archive film: warm dim light, maps, engraved lines, slow camera, paper and dust. One muted accent.",
    },
  },
  {
    name: t("Museum print"),
    tokens: {
      preset: "editorial_2d",
      surface_color: "#F3EBDD",
      brand_accent: "#A8321F",
      highlight_accent: "#2F5D62",
      text_primary: "#221D18",
      font_display: FRAUNCES,
      font_body: GEIST,
      backdrop: "arc",
      texture: "paper",
      art: "Engraved scientific plates: fine parallel lines for shade, labelled parts with thin leader lines, muted inks on old paper.",
    },
  },
  {
    name: t("Terminal"),
    tokens: {
      preset: "clean_motion_graphics",
      surface_color: "#07110B",
      brand_accent: "#39FF88",
      highlight_accent: "#FFD23F",
      text_primary: "#D8FFE6",
      font_display: JETBRAINS,
      font_body: JETBRAINS,
      backdrop: "grid",
      texture: "scanlines",
      art: "A green screen: thin lines, blocks and characters of one size, things appear in steps and never fade, blinking cursor.",
    },
  },
  {
    name: t("Clay studio"),
    tokens: {
      preset: "paper_cutout",
      surface_color: "#CDE7F0",
      brand_accent: "#C2410C",
      highlight_accent: "#7A4FD0",
      text_primary: "#1E2A3A",
      font_display: BALOO,
      font_body: NUNITO,
      backdrop: "hills",
      texture: "none",
      art: "Soft clay figures: fat round shapes, no outlines, big soft highlights and shadows, small bounces, slightly uneven surfaces.",
    },
  },
  {
    name: t("Candy"),
    tokens: {
      preset: "paper_cutout",
      surface_color: "#FFD6E8",
      brand_accent: "#D6186F",
      highlight_accent: "#5B34D6",
      text_primary: "#34102A",
      font_display: BALOO,
      font_body: NUNITO,
      backdrop: "blobs",
      texture: "none",
      art: "Round, sweet and bouncy: big simple shapes, thick white outlines like stickers, springy movement.",
    },
  },
  {
    name: t("Newsroom"),
    tokens: {
      preset: "clean_motion_graphics",
      surface_color: "#0E1B3D",
      brand_accent: "#FF4B3E",
      highlight_accent: "#FFFFFF",
      text_primary: "#FFFFFF",
      font_display: ARCHIVO,
      font_body: GEIST,
      backdrop: "stripes",
      texture: "none",
      art: "Sharp and quick like a news graphic: maps, charts, bold numbers, slanted panels that slide in, thin rules.",
    },
  },
  {
    name: t("Night sky"),
    tokens: {
      preset: "cinematic_illustration",
      surface_color: "#090C24",
      brand_accent: "#8FA8FF",
      highlight_accent: "#FFD27A",
      text_primary: "#F0F2FF",
      font_display: SPACE,
      font_body: INTER,
      backdrop: "stars",
      texture: "dust",
      art: "Space: tiny bright points, large dark curved bodies lit from one side, thin orbits, very slow camera.",
    },
  },
  {
    name: t("Swiss poster"),
    tokens: {
      preset: "clean_motion_graphics",
      surface_color: "#F4F2EC",
      brand_accent: "#E2231A",
      highlight_accent: "#111111",
      text_primary: "#111111",
      font_display: ARCHIVO,
      font_body: GEIST,
      backdrop: "plain",
      texture: "none",
      art: "Only a few large geometric shapes, a strict grid, one red, lots of empty space. Movement is precise and straight.",
    },
  },
  {
    name: t("Risograph"),
    tokens: {
      preset: "editorial_2d",
      surface_color: "#F7F1E3",
      brand_accent: "#F0466E",
      highlight_accent: "#0F67A8",
      text_primary: "#1D2340",
      font_display: BRICOLAGE,
      font_body: GEIST,
      backdrop: "dots",
      texture: "halftone",
      art: "Two inks printed on top of each other and slightly out of place, coarse dots, visible overprint where shapes overlap. No other colors.",
    },
  },
  {
    name: t("Vintage cinema"),
    tokens: {
      preset: "cinematic_illustration",
      surface_color: "#1A1111",
      brand_accent: "#E0B15A",
      highlight_accent: "#C94F3D",
      text_primary: "#F7EAD7",
      font_display: OSWALD,
      font_body: INTER,
      backdrop: "rays",
      texture: "grain",
      art: "Film posters of the seventies: strong silhouettes against a large sun, warm faded colors, grain, slow zooms.",
    },
  },
  {
    name: t("Sunny day"),
    tokens: {
      preset: "paper_cutout",
      surface_color: "#FFE08A",
      brand_accent: "#D9480F",
      highlight_accent: "#0B7285",
      text_primary: "#2B1D0E",
      font_display: BRICOLAGE,
      font_body: GEIST,
      backdrop: "rays",
      texture: "paper",
      art: "Cheerful cut paper: layers with small shadows, sun, hills and clouds, everything pops up like in a picture book.",
    },
  },
  {
    name: t("Forest walk"),
    tokens: {
      preset: "paper_cutout",
      surface_color: "#DDE8CF",
      brand_accent: "#2F7D4F",
      highlight_accent: "#A8550F",
      text_primary: "#1B2A1E",
      font_display: FRAUNCES,
      font_body: GEIST,
      backdrop: "hills",
      texture: "paper",
      art: "Layered leaves and hills, soft greens, animals and plants as simple silhouettes with a few lines of detail, gentle wind in everything.",
    },
  },
  {
    name: t("Horror story"),
    tokens: {
      preset: "cinematic_illustration",
      surface_color: "#0A0808",
      brand_accent: "#C3141E",
      highlight_accent: "#8A8F98",
      text_primary: "#ECE6E1",
      font_display: PLAYFAIR,
      font_body: INTER,
      backdrop: "beams",
      texture: "vignette",
      art: "Almost everything is black. One weak light shows only part of a thing. Slow approach, then a sudden cut. Red only for what matters.",
    },
  },
  {
    name: t("Lab notes"),
    tokens: {
      preset: "editorial_2d",
      surface_color: "#F5F8FB",
      brand_accent: "#2563EB",
      highlight_accent: "#E4572E",
      text_primary: "#14202E",
      font_display: IBM,
      font_body: IBM,
      backdrop: "grid",
      texture: "none",
      art: "Clean cutaways and diagrams on graph paper: thin even lines, one tint for each part, numbered labels, exact movement that explains.",
    },
  },
  {
    name: t("Vapor"),
    tokens: {
      preset: "clean_motion_graphics",
      surface_color: "#2A1056",
      brand_accent: "#FF8AE2",
      highlight_accent: "#6FF2FF",
      text_primary: "#FFF1FF",
      font_display: SYNE,
      font_body: GEIST,
      backdrop: "horizon",
      texture: "scanlines",
      art: "A dreamy eighties sunset: striped sun, grid floor to the horizon, chrome edges, pink to blue gradients.",
    },
  },
  {
    name: t("Street"),
    tokens: {
      preset: "editorial_2d",
      surface_color: "#FFD400",
      brand_accent: "#111111",
      highlight_accent: "#D7263D",
      text_primary: "#111111",
      font_display: ANTON,
      font_body: INTER,
      backdrop: "checks",
      texture: "dust",
      art: "Stencils, spray and torn posters: huge letters, rough edges, things slapped onto the wall with a hit.",
    },
  },
  {
    name: t("Watercolor"),
    tokens: {
      preset: "paper_cutout",
      surface_color: "#FBF7F0",
      brand_accent: "#3C7A99",
      highlight_accent: "#D06A4C",
      text_primary: "#2B2F38",
      font_display: FRAUNCES,
      font_body: GEIST,
      backdrop: "blobs",
      texture: "paper",
      art: "Washes of thin color that spread and leave darker edges, white paper left open, few fine ink lines on top.",
    },
  },
  {
    name: t("Gold and black"),
    tokens: {
      preset: "clean_motion_graphics",
      surface_color: "#0D0D0D",
      brand_accent: "#D9B45B",
      highlight_accent: "#F5E3B3",
      text_primary: "#FBF6E9",
      font_display: PLAYFAIR,
      font_body: INTER,
      backdrop: "arc",
      texture: "none",
      art: "Quiet luxury: thin gold lines, large empty black, slow light that travels along edges, few words.",
    },
  },
];

/** Everything that makes a look. What is left out of one stands for the usual. */
const LOOK_KEYS: Array<keyof StyleTokens> = [
  "preset",
  "surface_color",
  "brand_accent",
  "highlight_accent",
  "text_primary",
  "font_display",
  "font_body",
  "backdrop",
  "texture",
  "art",
];

export const sameStyle = (a: StyleTokens, b: StyleTokens): boolean =>
  LOOK_KEYS.every((key) => (a[key] ?? "").toUpperCase() === (b[key] ?? "").toUpperCase());

/** A whole look as a change to another one, so that nothing of the old one is left. */
export const wholeStyle = (style: StyleTokens): StyleTokens => ({
  ...style,
  backdrop: style.backdrop ?? null,
  texture: style.texture ?? null,
  art: style.art ?? null,
});
