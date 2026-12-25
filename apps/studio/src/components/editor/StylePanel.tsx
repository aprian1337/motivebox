import React, { useState } from "react";
import {
  BackdropPicture,
  FONT_PAIRINGS,
  backdropOf,
  calculateWcagContrast,
} from "@motivebox/compositions";
import type { StyleTokens } from "@motivebox/contracts";
import type { ProjectLogo } from "../../lib/api.js";
import { sameFinish, type Finish } from "../../lib/episodeDefaults.js";
import { LOOKS, sameStyle } from "../../lib/looks.js";
import { saveOwnLook, useOwnLooks } from "../../lib/ownLooks.js";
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

type Backdrop = NonNullable<StyleTokens["backdrop"]>;
const BACKDROPS: Array<[Backdrop, string]> = [
  ["plain", t("Plain")],
  ["arc", t("Arc")],
  ["grid", t("Grid")],
  ["dots", t("Dots")],
  ["hills", t("Hills")],
  ["horizon", t("Horizon")],
  ["rays", t("Rays")],
  ["waves", t("Waves")],
  ["blobs", t("Blobs")],
  ["stripes", t("Stripes")],
  ["stars", t("Stars")],
  ["rings", t("Rings")],
  ["checks", t("Checks")],
  ["beams", t("Beams of light")],
];

const TEXTURES: Array<[NonNullable<StyleTokens["texture"]>, string]> = [
  ["none", t("Nothing")],
  ["grain", t("Film grain")],
  ["paper", t("Paper")],
  ["halftone", t("Print dots")],
  ["scanlines", t("Screen lines")],
  ["dust", t("Dust")],
  ["vignette", t("Dark edges")],
];

const MAX_ART_CHARS = 600;

/** Keeps the look under a name, to use again in every project of the workspace. */
const KeepLook: React.FC<{ style: StyleTokens }> = ({ style }) => {
  const own = useOwnLooks();
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known =
    LOOKS.some((look) => sameStyle(look.tokens, style)) ||
    own?.some((look) => sameStyle(look.style, style));
  if (!own || known) return null;
  if (name === null) {
    return (
      <button type="button" className="mb-btn mt-1" onClick={() => setName("")}>
        {t("Save as your own look")}
      </button>
    );
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await saveOwnLook(name.trim(), style);
      setName(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={(e) => void save(e)}>
      <label className="mb-label" htmlFor="own-look-name">
        {t("Name of your look")}
      </label>
      <div className="flex gap-2">
        <input
          id="own-look-name"
          className="mb-input"
          value={name}
          maxLength={40}
          autoFocus
          placeholder={t("Night market")}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="mb-btn" disabled={saving || !name.trim()}>
          {saving ? t("Saving...") : t("Save")}
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {error}
        </p>
      ) : null}
    </form>
  );
};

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
      <p className="mb-label">{t("Backdrop")}</p>
      <div className="mb-field mb-tiles mb-tiles-3" role="radiogroup" aria-label={t("Backdrop")}>
        {BACKDROPS.map(([value, label]) => (
          <label key={value} className="mb-tile">
            <input
              type="radio"
              name="style-backdrop"
              checked={backdropOf(styleTokens) === value}
              onChange={() => onChangeStyle({ backdrop: value })}
            />
            <span className="mb-tile-art" aria-hidden="true">
              <BackdropPicture
                styleTokens={{ ...styleTokens, backdrop: value }}
                seed=""
                width={160}
                height={110}
              />
            </span>
            {label}
          </label>
        ))}
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="style-texture">
          {t("Over the picture")}
        </label>
        <select
          id="style-texture"
          className="mb-select"
          value={styleTokens.texture ?? "none"}
          onChange={(e) =>
            onChangeStyle({ texture: TEXTURES.find(([value]) => value === e.target.value)?.[0] })
          }
        >
          {TEXTURES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="mb-field">
        <label className="mb-label" htmlFor="style-art">
          {t("How things are drawn")}
          <span>{t("The AI follows this in every scene")}</span>
        </label>
        <textarea
          id="style-art"
          className="mb-textarea"
          rows={4}
          maxLength={MAX_ART_CHARS}
          value={styleTokens.art ?? ""}
          placeholder={t(
            "Like an old comic: thick black lines, dots for shade, speed lines when something moves"
          )}
          onChange={(e) => onChangeStyle({ art: e.target.value || null })}
        />
      </div>
      <KeepLook style={styleTokens} />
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
    (!sameStyle(styleTokens, identityStyle) || !sameFinish(finish, projectFinish));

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
