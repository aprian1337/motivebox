import React, { useState } from "react";
import { FONT_PAIRINGS, calculateWcagContrast } from "@motivebox/compositions";
import type { StyleTokens } from "@motivebox/contracts";
import type { ProjectLogo } from "../../lib/api.js";
import { sameFinish, type Finish } from "../../lib/episodeDefaults.js";
import { LookPicker } from "../LookPicker.js";
import { FinishFields } from "./FinishFields.js";
import { t, tx } from "../../lib/i18n.js";

export interface StylePanelProps {
  finish: Finish;
  /** The finish the project starts episodes with. */
  projectFinish: Finish;
  logos: ProjectLogo[];
  onUploadLogo: ((file: File) => Promise<ProjectLogo>) | null;
  onChangeFinish: (patch: Partial<Finish>) => void;
  styleTokens: StyleTokens;
  /** The project's saved look, or null when there is none to compare with. */
  identityStyle: StyleTokens | null;
  onChangeStyle: (patch: Partial<StyleTokens>) => void;
  onUseProjectLook: () => void;
  /** Null when there is no server to save to. */
  onSaveToIdentity: (() => Promise<void>) | null;
  /** The project keeps one look for every episode. */
  locked: boolean;
  /** Set when the project has a newer identity than this episode was made with. */
  newerIdentity: { version: number; onUse: () => Promise<void> } | null;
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
  { key: "surface_color", label: t("Background") },
  { key: "brand_accent", label: t("Accent") },
  { key: "highlight_accent", label: t("Highlight") },
  { key: "text_primary", label: t("Text") },
];

export const StyleFields: React.FC<{
  styleTokens: StyleTokens;
  onChangeStyle: (patch: Partial<StyleTokens>) => void;
}> = ({ styleTokens, onChangeStyle }) => {
  const contrast = calculateWcagContrast(styleTokens.text_primary, styleTokens.surface_color);
  const activePairing = FONT_PAIRINGS.find((p) => p.display === styleTokens.font_display)?.id ?? "";

  return (
    <div>
      <LookPicker value={styleTokens} onChange={onChangeStyle} />
      {COLOR_FIELDS.map(({ key, label }) => (
        <div key={key} className="mb-2 grid grid-cols-[1fr_40px_104px] items-center gap-2">
          <label htmlFor={`style-${key}`} className="text-sm">
            {label}
          </label>
          <input
            type="color"
            aria-label={t("{label} color picker", { label })}
            className="mb-swatch"
            value={styleTokens[key]}
            onChange={(e) => onChangeStyle({ [key]: e.target.value.toUpperCase() })}
          />
          <HexInput
            id={`style-${key}`}
            value={styleTokens[key]}
            onCommit={(hex) => onChangeStyle({ [key]: hex })}
          />
        </div>
      ))}
      {contrast < 4.5 ? (
        <p role="alert" className="mt-1 text-sm text-warn">
          {tx("Text is hard to read on this background ({toFixed}:1, aim for 4.5:1).", {
            toFixed: contrast.toFixed(1),
          })}
        </p>
      ) : null}
      <div className="mb-field mt-5">
        <label className="mb-label" htmlFor="style-font-pairing">
          {t("Fonts")}
        </label>
        <select
          id="style-font-pairing"
          className="mb-select"
          value={activePairing}
          onChange={(e) => {
            const found = FONT_PAIRINGS.find((p) => p.id === e.target.value);
            if (found) onChangeStyle({ font_display: found.display, font_body: found.body });
          }}
        >
          {activePairing ? null : <option value="">{t("Custom")}</option>}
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

export const StylePanel: React.FC<StylePanelProps> = ({
  finish,
  projectFinish,
  logos,
  onUploadLogo,
  onChangeFinish,
  styleTokens,
  identityStyle,
  onChangeStyle,
  onUseProjectLook,
  onSaveToIdentity,
  locked,
  newerIdentity,
}) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const differs =
    identityStyle !== null &&
    (stylesDiffer(styleTokens, identityStyle) || !sameFinish(finish, projectFinish));

  const run = async (task: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {newerIdentity ? (
        <div className="mb-5 rounded-md bg-accent-soft p-4 text-sm">
          <p>
            {tx("Your project moved on to version {version} since this episode started.", {
              version: newerIdentity.version,
            })}
          </p>
          <button
            type="button"
            className="mb-text-btn mt-1"
            disabled={saving}
            onClick={() => void run(newerIdentity.onUse)}
          >
            {saving
              ? t("Updating...")
              : t("Use version {version} here", { version: newerIdentity.version })}
          </button>
        </div>
      ) : null}
      {locked ? (
        <p className="mb-5 text-sm leading-relaxed text-ink-secondary">
          {t(
            "Every episode of this project has the same look. Change it, or unlock it, in Identity."
          )}
        </p>
      ) : (
        <>
          <StyleFields styleTokens={styleTokens} onChangeStyle={onChangeStyle} />
          <h3 className="mt-7 mb-3 text-[15px] font-bold">{t("Finish")}</h3>
          <FinishFields
            value={finish}
            logos={logos}
            onUpload={onUploadLogo}
            onChange={onChangeFinish}
          />
        </>
      )}
      {differs && !newerIdentity ? (
        <div className="mt-5 border-t border-line pt-4">
          <p className="text-sm leading-relaxed text-ink-secondary">
            {t("This episode looks different from the rest of the project.")}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" className="mb-btn" onClick={onUseProjectLook}>
              {t("Use project look")}
            </button>
            {onSaveToIdentity && !locked ? (
              <button
                type="button"
                className="mb-btn"
                disabled={saving}
                onClick={() => void run(onSaveToIdentity)}
              >
                {saving ? t("Saving...") : t("Make it the project look")}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {error}
        </p>
      ) : null}
    </div>
  );
};
