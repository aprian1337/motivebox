import React, { useRef, useState } from "react";
import { UploadSimple } from "@phosphor-icons/react";
import { FOOTAGE_LOOKS } from "@motivebox/compositions";
import type { FootageLook } from "@motivebox/contracts";
import type { ProjectLogo } from "../../lib/api.js";
import type { Finish } from "../../lib/episodeDefaults.js";
import { t } from "../../lib/i18n.js";
import { Slider } from "./CaptionLook.js";

const LOOKS: Array<{ value: FootageLook | null; label: string }> = [
  { value: null, label: t("As filmed") },
  { value: "warm", label: t("Warm") },
  { value: "cool", label: t("Cool") },
  { value: "vivid", label: t("Vivid") },
  { value: "film", label: t("Faded film") },
  { value: "mono", label: t("Black and white") },
];

const CORNERS = [
  { value: "top_left", label: t("Left") },
  { value: "top_right", label: t("Right") },
] as const;

/** The channel's logo, the color of its footage and the progress bar. */
export const FinishFields: React.FC<{
  value: Finish;
  logos: ProjectLogo[];
  /** Null without a server to keep the file. */
  onUpload: ((file: File) => Promise<ProjectLogo>) | null;
  onChange: (patch: Partial<Finish>) => void;
}> = ({ value: { logo, footage_look, progress_bar }, logos, onUpload, onChange }) => {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = logos.find(({ id }) => id === logo?.asset_id)?.url;

  const use = (asset_id: string) =>
    onChange({
      logo: { corner: "top_right", size_pct: 14, opacity_pct: 100, ...logo, asset_id },
    });

  const add = async (file: File) => {
    if (!onUpload) return;
    setBusy(true);
    setError(null);
    try {
      use((await onUpload(file)).id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {onUpload ? (
        <div className="mb-field">
          <span className="mb-label">{t("Logo")}</span>
          {logo && url ? (
            <div className="mb-logo-preview">
              <img src={url} alt={t("Your logo")} />
              <img src={url} alt="" />
            </div>
          ) : null}
          <input
            ref={picker}
            type="file"
            hidden
            accept="image/png,image/webp,image/jpeg"
            onChange={(e) => {
              const [file] = e.target.files ?? [];
              e.target.value = "";
              if (file) void add(file);
            }}
          />
          <button
            type="button"
            className="mb-btn w-full"
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            <UploadSimple size={16} aria-hidden="true" />
            {busy ? t("Uploading...") : logo ? t("Change the logo") : t("Add your logo")}
          </button>
          {!logo && logos.length > 0 ? (
            <button type="button" className="mb-text-btn mt-1" onClick={() => use(logos[0].id)}>
              {t("Use the project's logo")}
            </button>
          ) : null}
          {logo ? (
            <button
              type="button"
              className="mb-text-btn mt-1"
              onClick={() => onChange({ logo: null })}
            >
              {t("Remove the logo")}
            </button>
          ) : (
            <p className="mt-2 text-sm text-ink-secondary">
              {t("PNG or WebP with a clear background works best.")}
            </p>
          )}
          {error ? (
            <p role="alert" className="mt-2 text-sm text-err">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
      {logo ? (
        <>
          <div className="mb-field mb-segmented" role="group" aria-label={t("Logo corner")}>
            {CORNERS.map((corner) => (
              <button
                key={corner.value}
                type="button"
                aria-pressed={(logo.corner ?? "top_right") === corner.value}
                onClick={() => onChange({ logo: { ...logo, corner: corner.value } })}
              >
                {corner.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-x-4">
            <Slider
              id="logo-size"
              label={t("Width")}
              unit="%"
              min={6}
              max={30}
              step={1}
              value={logo.size_pct ?? 14}
              onChange={(size_pct) => onChange({ logo: { ...logo, size_pct } })}
            />
            <Slider
              id="logo-opacity"
              label={t("Strength")}
              unit="%"
              min={20}
              max={100}
              step={5}
              value={logo.opacity_pct ?? 100}
              onChange={(opacity_pct) => onChange({ logo: { ...logo, opacity_pct } })}
            />
          </div>
        </>
      ) : null}

      <span className="mb-label">{t("Footage color")}</span>
      <div
        className="mb-field mb-tiles mb-tiles-3"
        role="radiogroup"
        aria-label={t("Footage color")}
      >
        {LOOKS.map(({ value, label }) => (
          <label key={label} className="mb-tile">
            <input
              type="radio"
              name="footage-look"
              checked={(footage_look ?? null) === value}
              onChange={() => onChange({ footage_look: value })}
            />
            <span className="mb-tile-art" aria-hidden="true">
              <img
                src="/look.webp"
                alt=""
                style={{ filter: value ? FOOTAGE_LOOKS[value] : undefined }}
              />
            </span>
            {label}
          </label>
        ))}
      </div>
      <label className="mb-check">
        <input
          type="checkbox"
          checked={Boolean(progress_bar)}
          onChange={(e) => onChange({ progress_bar: e.target.checked })}
        />
        {t("Show how far the episode is")}
      </label>
    </div>
  );
};
