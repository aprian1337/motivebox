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

/** Starting points for a channel's look, shown on the home page and in Identity. */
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
];

export const isLook = (style: StyleTokens, look: Look): boolean =>
  style.surface_color === look.tokens.surface_color &&
  style.brand_accent === look.tokens.brand_accent;
