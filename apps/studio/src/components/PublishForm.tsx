import React, { useState } from "react";
import { ArrowSquareOut } from "@phosphor-icons/react";
import type { VideoResponse } from "../lib/api.js";
import type { Studio } from "../lib/useStudio.js";
import { dateLocale, t, tx } from "../lib/i18n.js";

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** Keeps track of where an episode went live. An upload to YouTube fills it in by itself. */
export const PublishForm: React.FC<{ studio: Studio; video: VideoResponse }> = ({
  studio,
  video,
}) => {
  const [url, setUrl] = useState(video.published_url ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = video.published_at;

  const save = async (published: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await studio.publishEpisode(video.id, published, url.trim());
      if (!published) setUrl("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save(true);
      }}
    >
      <div className="mb-label">
        <label htmlFor="published-url">
          {live
            ? t("Live since {live}", { live: shortDate(live) })
            : t("Link to the published video")}
        </label>
        {video.published_url ? (
          <a
            href={video.published_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline"
          >
            {tx("Watch {arrowsquareout}", {
              arrowsquareout: <ArrowSquareOut size={14} aria-hidden="true" />,
            })}
          </a>
        ) : null}
      </div>
      <input
        id="published-url"
        type="url"
        className="mb-input"
        placeholder="https://youtube.com/shorts/..."
        value={url}
        onChange={(e) => setUrl(e.target.value)}
      />
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex items-center gap-3">
        <button
          type="submit"
          className="mb-btn"
          disabled={busy || (Boolean(live) && url.trim() === (video.published_url ?? ""))}
        >
          {live ? t("Save link") : t("Mark as published")}
        </button>
        {live ? (
          <button
            type="button"
            className="mb-text-btn"
            disabled={busy}
            onClick={() => void save(false)}
          >
            {t("Not live anymore")}
          </button>
        ) : null}
      </div>
    </form>
  );
};
