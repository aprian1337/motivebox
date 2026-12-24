import React, { useState } from "react";
import { FONT_PAIRINGS, calculateWcagContrast } from "@motivebox/compositions";
import type { StyleTokens } from "@motivebox/contracts";

export interface StyleInspectorTabProps {
  styleTokens: StyleTokens;
  /** The project's saved look, or null when there is none to compare with. */
  identityStyle: StyleTokens | null;
  onChangeStyle: (patch: Partial<StyleTokens>) => void;
  /** Null when there is no server to save to. */
  onSaveToIdentity: (() => Promise<void>) | null;
}

const STYLE_KEYS: Array<keyof StyleTokens> = [
  "surface_color",
  "brand_accent",
  "highlight_accent",
  "text_primary",
  "font_display",
  "font_body",
];

function stylesDiffer(a: StyleTokens, b: StyleTokens): boolean {
  return STYLE_KEYS.some((key) => a[key].toUpperCase() !== b[key].toUpperCase());
}

const HexInput: React.FC<{ id: string; value: string; onCommit: (hex: string) => void }> = ({
  id,
  value,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      id={id}
      type="text"
      className="mb-input mb-mono"
      value={draft ?? value}
      maxLength={7}
      spellCheck={false}
      onChange={(e) => {
        const next = e.target.value.trim();
        setDraft(next);
        if (/^#[0-9A-Fa-f]{6}$/.test(next)) onCommit(next.toUpperCase());
      }}
      onBlur={() => setDraft(null)}
    />
  );
};

const COLOR_FIELDS: Array<{
  key: "surface_color" | "brand_accent" | "highlight_accent" | "text_primary";
  label: string;
}> = [
  { key: "surface_color", label: "Background" },
  { key: "brand_accent", label: "Accent" },
  { key: "highlight_accent", label: "Highlight" },
  { key: "text_primary", label: "Text" },
];

export const StyleFields: React.FC<{
  styleTokens: StyleTokens;
  onChangeStyle: (patch: Partial<StyleTokens>) => void;
}> = ({ styleTokens, onChangeStyle }) => {
  const contrast = calculateWcagContrast(styleTokens.text_primary, styleTokens.surface_color);
  const activePairing = FONT_PAIRINGS.find((p) => p.display === styleTokens.font_display)?.id ?? "";

  return (
    <div>
      <div className="mb-field-group">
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
                  <HexInput
                    id={`style-${field.key}`}
                    value={val}
                    onCommit={(hex) => onChangeStyle({ [field.key]: hex })}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {contrast < 4.5 ? (
          <p role="alert" className="mt-1 text-xs text-warn">
            Text is hard to read on this background ({contrast.toFixed(1)}:1, aim for 4.5:1).
          </p>
        ) : null}
      </div>

      <div className="mb-field-group border-t border-line pt-3">
        <label className="mb-label" htmlFor="style-font-pairing">
          <span>Fonts</span>
        </label>
        <select
          id="style-font-pairing"
          className="mb-select"
          value={activePairing}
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
          {activePairing ? null : <option value="">Custom</option>}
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

export const StyleInspectorTab: React.FC<StyleInspectorTabProps> = ({
  styleTokens,
  identityStyle,
  onChangeStyle,
  onSaveToIdentity,
}) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const differs = identityStyle !== null && stylesDiffer(styleTokens, identityStyle);

  const save = async () => {
    if (!onSaveToIdentity) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveToIdentity();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <StyleFields styleTokens={styleTokens} onChangeStyle={onChangeStyle} />
      {differs ? (
        <div className="border-t border-line pt-3">
          <p className="text-xs leading-relaxed text-ink-secondary">
            This episode looks different from the rest of the project.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              className="mb-btn mb-btn-sm"
              onClick={() => onChangeStyle(identityStyle)}
            >
              Use project look
            </button>
            {onSaveToIdentity ? (
              <button
                type="button"
                className="mb-btn mb-btn-sm"
                disabled={saving}
                onClick={() => void save()}
              >
                {saving ? "Saving..." : "Make it the project look"}
              </button>
            ) : null}
          </div>
          {error ? (
            <p role="alert" className="mt-2 text-xs text-err">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
