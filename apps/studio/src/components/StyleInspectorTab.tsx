import React from "react";
import { ArrowCounterClockwise, ArrowUpRight } from "@phosphor-icons/react";
import { calculateWcagContrast, getReadableInk } from "@motivebox/compositions";
import type { StyleTokens } from "@motivebox/contracts";

export interface StyleInspectorTabProps {
  styleTokens: StyleTokens;
  identityBaselineStyle: StyleTokens;
  onChangeStyle: (patch: Partial<StyleTokens>) => void;
  onResetToIdentity: () => void;
  onPromoteToIdentity: () => void;
}

const FONT_PAIRINGS: Array<{
  id: string;
  label: string;
  display: string;
  body: string;
}> = [
  {
    id: "instrument-geist",
    label: "Instrument Sans + Geist (Default)",
    display: "'Instrument Sans Variable', 'Instrument Sans', sans-serif",
    body: "'Geist Variable', 'Geist', sans-serif",
  },
  {
    id: "space-inter",
    label: "Space Grotesk + Inter",
    display: "'Space Grotesk', 'Instrument Sans', sans-serif",
    body: "'Inter', 'Geist', sans-serif",
  },
  {
    id: "dm-geist",
    label: "DM Sans + Geist",
    display: "'DM Sans', 'Instrument Sans', sans-serif",
    body: "'Geist Variable', 'Geist', sans-serif",
  },
  {
    id: "manrope-geist",
    label: "Manrope + Geist",
    display: "'Manrope', 'Instrument Sans', sans-serif",
    body: "'Geist Variable', 'Geist', sans-serif",
  },
  {
    id: "ibm-plex",
    label: "IBM Plex Sans (Editorial Tech)",
    display: "'IBM Plex Sans', 'Instrument Sans', sans-serif",
    body: "'IBM Plex Sans', 'Geist', sans-serif",
  },
  {
    id: "bricolage-geist",
    label: "Bricolage Grotesque + Geist",
    display: "'Bricolage Grotesque', 'Instrument Sans', sans-serif",
    body: "'Geist Variable', 'Geist', sans-serif",
  },
];

function stylesDiffer(a: StyleTokens, b: StyleTokens): boolean {
  return (
    a.preset !== b.preset ||
    a.surface_color.toUpperCase() !== b.surface_color.toUpperCase() ||
    a.brand_accent.toUpperCase() !== b.brand_accent.toUpperCase() ||
    a.highlight_accent.toUpperCase() !== b.highlight_accent.toUpperCase() ||
    a.text_primary.toUpperCase() !== b.text_primary.toUpperCase() ||
    a.font_display !== b.font_display ||
    a.font_body !== b.font_body
  );
}

const COLOR_FIELDS: Array<{
  key: "surface_color" | "brand_accent" | "highlight_accent" | "text_primary";
  label: string;
}> = [
  { key: "surface_color", label: "Canvas Surface" },
  { key: "brand_accent", label: "Brand Accent" },
  { key: "highlight_accent", label: "Highlight Cue" },
  { key: "text_primary", label: "Primary Ink" },
];

export const StyleInspectorTab: React.FC<StyleInspectorTabProps> = ({
  styleTokens,
  identityBaselineStyle,
  onChangeStyle,
  onResetToIdentity,
  onPromoteToIdentity,
}) => {
  const isOverridden = stylesDiffer(styleTokens, identityBaselineStyle);
  const textContrast = calculateWcagContrast(styleTokens.text_primary, styleTokens.surface_color);
  const accentInk = getReadableInk(styleTokens.brand_accent);
  const accentContrast = calculateWcagContrast(accentInk, styleTokens.brand_accent);
  const contrastGrade = textContrast >= 7 ? "AAA" : textContrast >= 4.5 ? "AA" : "Low";

  const activeFontPairing =
    FONT_PAIRINGS.find((p) => p.display === styleTokens.font_display)?.id ?? FONT_PAIRINGS[0].id;

  return (
    <div>
      {isOverridden ? (
        <div className="mb-override-card">
          <div className="mb-override-top">
            <span className="mb-badge mb-badge-warn">Local Style Override</span>
            <span className="mb-override-note">Identity locked</span>
          </div>
          <div className="mb-override-actions">
            <button
              type="button"
              className="mb-btn mb-btn-sm"
              onClick={onResetToIdentity}
            >
              <ArrowCounterClockwise size={12} aria-hidden="true" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              className="mb-btn mb-btn-sm"
              onClick={onPromoteToIdentity}
            >
              <ArrowUpRight size={12} aria-hidden="true" />
              <span>Promote to Identity</span>
            </button>
          </div>
        </div>
      ) : null}

      <div className="mb-field-group">
        <div className="mb-label">
          <span>WCAG Readability Guard</span>
          <span
            className={`mb-badge mb-mono ${
              textContrast >= 4.5 ? "mb-badge-ok" : "mb-badge-danger"
            }`}
          >
            {textContrast.toFixed(1)}:1 · {contrastGrade}
          </span>
        </div>
        <div className="mb-contrast-preview" style={{ background: styleTokens.surface_color }}>
          <span style={{ color: styleTokens.text_primary, fontWeight: 600 }}>
            Headline &amp; Caption Ink
          </span>
          <span
            className="mb-contrast-pill"
            style={{
              background: styleTokens.brand_accent,
              color: accentInk,
            }}
          >
            CTA · {accentContrast.toFixed(1)}:1
          </span>
        </div>
      </div>

      <div className="mb-field-group border-t border-line pt-3">
        <div className="mb-label">
          <span>Composition Palette</span>
          <span className="mb-mono">{styleTokens.preset}</span>
        </div>
        <div className="mb-color-grid">
          {COLOR_FIELDS.map((field) => {
            const val = styleTokens[field.key];
            return (
              <div key={field.key} className="mb-color-row">
                <label className="mb-color-label" htmlFor={`style-${field.key}`}>
                  {field.label}
                </label>
                <div className="mb-color-controls">
                  <input
                    id={`style-${field.key}-picker`}
                    type="color"
                    aria-label={`${field.label} color swatch`}
                    className="mb-color-swatch"
                    value={/^#[0-9A-Fa-f]{6}$/.test(val) ? val : "#0C0E12"}
                    onChange={(e) => onChangeStyle({ [field.key]: e.target.value.toUpperCase() })}
                  />
                  <input
                    id={`style-${field.key}`}
                    type="text"
                    className="mb-input mb-mono"
                    value={val}
                    maxLength={7}
                    onChange={(e) => {
                      const next = e.target.value.trim();
                      if (/^#[0-9A-Fa-f]{6}$/.test(next)) {
                        onChangeStyle({ [field.key]: next.toUpperCase() });
                      }
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mb-field-group border-t border-line pt-3">
        <label className="mb-label" htmlFor="style-font-pairing">
          <span>Typography Pairing</span>
        </label>
        <select
          id="style-font-pairing"
          className="mb-select"
          value={activeFontPairing}
          onChange={(e) => {
            const found = FONT_PAIRINGS.find((p) => p.id === e.target.value);
            if (found) {
              onChangeStyle({
                font_display: found.display,
                font_body: found.body,
              });
            }
          }}
        >
          {FONT_PAIRINGS.map((pairing) => (
            <option key={pairing.id} value={pairing.id}>
              {pairing.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
