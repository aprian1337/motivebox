import React, { useEffect, useRef, useState } from "react";
import { ImageSquare, Trash, UploadSimple, X } from "@phosphor-icons/react";
import type { OwnMedia } from "../../lib/api.js";
import { MEDIA_TYPES } from "../../lib/ownMedia.js";
import type { Studio } from "../../lib/useStudio.js";
import { ShotStill } from "./ShotStrip.js";
import { t, tx } from "../../lib/i18n.js";

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

const Tile: React.FC<{
  media: OwnMedia;
  wide: boolean;
  readOnly: boolean;
  onUse: () => void;
  onRemove: () => Promise<void>;
}> = ({ media, wide, readOnly, onUse, onRemove }) => {
  const [asking, setAsking] = useState(false);
  const seconds = Math.round(media.duration_ms / 1000);
  return (
    <div className="mb-own" onMouseLeave={() => setAsking(false)}>
      <button
        type="button"
        className="mb-take"
        data-wide={wide}
        disabled={readOnly}
        aria-label={t("Use {name}, {v}", {
          name: media.name,
          v: media.still ? t("photo") : `${seconds} seconds`,
        })}
        onClick={onUse}
      >
        <ShotStill url={media.url} still={media.still} />
        <span className="mb-take-time">
          {media.still ? <ImageSquare size={14} aria-label={t("Photo")} /> : `${seconds} s`}
        </span>
      </button>
      {readOnly ? null : asking ? (
        <button
          type="button"
          autoFocus
          className="mb-own-remove"
          data-sure
          onBlur={() => setAsking(false)}
          onClick={() => void onRemove().finally(() => setAsking(false))}
        >
          {t("Delete file")}
        </button>
      ) : (
        <button
          type="button"
          className="mb-own-remove"
          aria-label={t("Delete {name}", { name: media.name })}
          onClick={() => setAsking(true)}
        >
          <Trash size={16} aria-hidden="true" />
        </button>
      )}
      <p className="truncate text-[13px] text-ink-secondary" title={media.name}>
        {media.name}
      </p>
    </div>
  );
};

/** The creator's own clips and photos. One file goes straight into the open shot. */
export const OwnMediaPanel: React.FC<{
  studio: Studio;
  wide: boolean;
  onAdd: (files: File[]) => void;
  onUse: (media: OwnMedia) => void;
}> = ({ studio, wide, onAdd, onUse }) => {
  const { media, uploads, reload, remove, dismiss } = studio.ownMedia;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preparing = studio.activeJobs.filter((job) => job.stage === "own_clip").length;

  // Again whenever a clip is done, because only then it can be shown.
  useEffect(() => {
    reload().catch((err: unknown) => setError(messageOf(err)));
  }, [preparing, reload]);

  const take = (files: FileList | null) => {
    if (files?.length) onAdd([...files]);
  };
  const failed = error ?? studio.failureOf("own_clip");

  return (
    <div>
      <input
        ref={input}
        type="file"
        multiple
        accept={MEDIA_TYPES}
        aria-label={t("Your clips and photos")}
        className="hidden"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className="mb-drop"
        data-over={over}
        disabled={studio.readOnly}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
      >
        <UploadSimple size={22} aria-hidden="true" />
        <span className="font-semibold text-ink">{t("Add clips or photos")}</span>
        <span className="text-[13px] text-ink-secondary">
          {t("Clips up to 95 MB. The first minute is kept, without its sound.")}
        </span>
      </button>

      <ul aria-label={t("Uploads")} className="mt-3 empty:hidden">
        {uploads.map((upload) => (
          <li key={upload.id} className="py-2 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="truncate">{upload.name}</span>
              {upload.error ? (
                <button
                  type="button"
                  className="mb-icon-btn"
                  aria-label={t("Dismiss {name}", { name: upload.name })}
                  onClick={() => dismiss(upload.id)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : (
                <span className="mb-mono text-ink-secondary">{upload.sent}%</span>
              )}
            </div>
            {upload.error ? (
              <p role="alert" className="text-err">
                {upload.error}
              </p>
            ) : (
              <progress className="mb-progress" max={100} value={upload.sent}>
                {upload.sent}%
              </progress>
            )}
          </li>
        ))}
      </ul>
      {preparing > 0 ? (
        <p role="status" className="mt-3 text-sm text-ink-secondary">
          {tx("Preparing {v}. This can take a minute.", {
            v: preparing === 1 ? t("your clip") : `${preparing} clips`,
          })}
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {failed}
        </p>
      ) : null}

      {media && media.length > 0 ? (
        <div className="mb-takes" data-wide={wide}>
          {media.map((item) => (
            <Tile
              key={item.id}
              media={item}
              wide={wide}
              readOnly={studio.readOnly}
              onUse={() => onUse(item)}
              onRemove={async () => {
                setError(null);
                await remove(item.id).catch((err: unknown) => setError(messageOf(err)));
              }}
            />
          ))}
        </div>
      ) : media && uploads.length === 0 && preparing === 0 ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
          {t(
            "What you add here stays with the project, so later episodes can use it too. Add only what you made or may use."
          )}
        </p>
      ) : null}
    </div>
  );
};
