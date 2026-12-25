import React from "react";
import { getReadableInk } from "@motivebox/compositions";
import type {
  CaptionPosition,
  CaptionStyle,
  CaptionTrack,
  StyleTokens,
} from "@motivebox/contracts";
import { t } from "../../lib/i18n.js";

export const CAPTION_STYLES: Array<{ value: CaptionStyle; label: string }> = [
  { value: "word_highlight_pill", label: t("Highlighted word") },
  { value: "clean_subtitle_bar", label: t("Subtitle bar") },
  { value: "kinetic_pop", label: t("Word pop") },
  { value: "karaoke_fill", label: t("Karaoke") },
  { value: "marker_swipe", label: t("Marker") },
  { value: "word_by_word", label: t("One by one") },
  { value: "bold_impact", label: t("Big and loud") },
  { value: "soft_cinema", label: t("Quiet film") },
];

/** Two words in a caption style and in the colors of the episode, the second one being spoken. */
const Sample: React.FC<{ style: CaptionStyle; colors: StyleTokens }> = ({ style, colors }) => {
  const { surface_color, text_primary, brand_accent, highlight_accent } = colors;
  const covered = { background: brand_accent, color: getReadableInk(brand_accent) };
  const said: React.CSSProperties = {
    word_highlight_pill: { ...covered, borderRadius: 3 },
    clean_subtitle_bar: {},
    kinetic_pop: { color: highlight_accent, transform: "scale(1.14)" },
    karaoke_fill: {
      background: `linear-gradient(90deg, ${brand_accent} 55%, ${text_primary} 55%)`,
      backgroundClip: "text",
      color: "transparent",
    },
    marker_swipe: { ...covered, clipPath: "polygon(0 8%, 100% 0, 96% 100%, 0 94%)" },
    word_by_word: { transform: "translateY(-2px)" },
    bold_impact: { color: brand_accent, transform: "scale(1.08)" },
    soft_cinema: {},
  }[style];
  return (
    <span
      className="mb-tile-art"
      data-caption={style}
      aria-hidden="true"
      style={{ background: surface_color, color: text_primary, fontFamily: colors.font_display }}
    >
      <span>
        <b style={style === "karaoke_fill" ? { color: brand_accent } : undefined}>{t("Good")}</b>{" "}
        <b style={said}>{t("idea")}</b>
      </span>
    </span>
  );
};

const POSITIONS: Array<{ value: CaptionPosition; label: string }> = [
  { value: "top", label: t("Top") },
  { value: "center", label: t("Center") },
  { value: "bottom", label: t("Bottom") },
];

export const Slider: React.FC<{
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}> = ({ id, label, unit, value, onChange, ...range }) => (
  <div className="mb-field">
    <label className="mb-label" htmlFor={id}>
      <span>{label}</span>
      <span className="mb-mono">
        {value}
        {unit}
      </span>
    </label>
    <input
      id={id}
      type="range"
      value={value}
      {...range}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </div>
);

export type CaptionLook = Pick<
  CaptionTrack,
  "style" | "position" | "font_scale_pct" | "max_words_per_chunk"
>;

/** How captions look and where they sit. The words themselves are elsewhere. */
export const CaptionLookFields: React.FC<{
  value: CaptionLook;
  colors: StyleTokens;
  onChange: (patch: CaptionLook | Partial<CaptionLook>) => void;
}> = ({ value, colors, onChange }) => (
  <>
    <div className="mb-field mb-tiles" role="radiogroup" aria-label={t("Caption style")}>
      {CAPTION_STYLES.map((style) => (
        <label key={style.value} className="mb-tile">
          <input
            type="radio"
            name="caption-style"
            checked={value.style === style.value}
            onChange={() => onChange({ style: style.value })}
          />
          <Sample style={style.value} colors={colors} />
          {style.label}
        </label>
      ))}
    </div>
    <div className="mb-field mb-segmented" role="group" aria-label={t("Caption position")}>
      {POSITIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className="!px-2"
          aria-pressed={(value.position ?? "bottom") === option.value}
          onClick={() => onChange({ position: option.value })}
        >
          {option.label}
        </button>
      ))}
    </div>
    <Slider
      id="caption-size"
      label={t("Size")}
      unit="%"
      min={80}
      max={130}
      step={5}
      value={value.font_scale_pct ?? 100}
      onChange={(font_scale_pct) => onChange({ font_scale_pct })}
    />
    <Slider
      id="caption-words"
      label={t("Words at a time")}
      unit=""
      min={1}
      max={6}
      step={1}
      value={value.max_words_per_chunk ?? 4}
      onChange={(max_words_per_chunk) => onChange({ max_words_per_chunk })}
    />
  </>
);
