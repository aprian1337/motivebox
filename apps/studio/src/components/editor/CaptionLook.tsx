import React from "react";
import type { CaptionPosition, CaptionStyle, CaptionTrack } from "@motivebox/contracts";
import { t } from "../../lib/i18n.js";

export const CAPTION_STYLES: Array<{ value: CaptionStyle; label: string }> = [
  { value: "word_highlight_pill", label: t("Highlighted word") },
  { value: "clean_subtitle_bar", label: t("Subtitle bar") },
  { value: "kinetic_pop", label: t("Word pop") },
];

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
  onChange: (patch: CaptionLook | Partial<CaptionLook>) => void;
}> = ({ value, onChange }) => (
  <>
    <div className="mb-field grid gap-1" role="radiogroup" aria-label={t("Caption style")}>
      {CAPTION_STYLES.map((style) => (
        <label key={style.value} className="mb-check">
          <input
            type="radio"
            name="caption-style"
            checked={value.style === style.value}
            onChange={() => onChange({ style: style.value })}
          />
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
