import React, { useEffect, useState } from "react";
import { ArrowSquareOut, YoutubeLogo } from "@phosphor-icons/react";
import {
  studioApi,
  type ProductionResponse,
  type YoutubeDetails,
  type YoutubeStatus,
} from "../lib/api.js";
import { chapterLines, readChapters } from "../lib/chapters.js";
import { creditLines } from "../lib/footage.js";
import type { Studio } from "../lib/useStudio.js";

type Visibility = YoutubeDetails["privacy"] | "scheduled";

const MAX_TITLE = 100;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
/** YouTube refuses these two in titles and descriptions. */
const plain = (text: string) => text.replace(/[<>]/g, "");

/** What `datetime-local` wants: local time without a zone. */
const localInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

const tomorrowEvening = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(19, 0, 0, 0);
  return localInput(date);
};

/** The opening of the script, the chapters, then the sources, so viewers can check the claims. */
function draftDescription(production: ProductionResponse): string {
  const { script_text, research, scene_document, video } = production;
  const footage = creditLines(production).join("\n");
  const chapters = scene_document ? chapterLines(scene_document, video.title).join("\n") : "";
  const opening = readChapters(script_text ?? "")[0]
    .text.split(/(?<=[.!?])\s+/)
    .slice(0, 2)
    .join(" ");
  const sources = (
    (research as { sources?: Array<{ title?: string; url: string }> } | null)?.sources ?? []
  )
    .map((source) => `${source.title || source.url}\n${source.url}`)
    .join("\n\n");
  return plain(
    [opening, chapters, sources && `Sources\n\n${sources}`, footage && `Footage\n\n${footage}`]
      .filter(Boolean)
      .join("\n\n")
  );
}

/** The channel this project uploads to, and the page of the next video. */
export const YoutubeUpload: React.FC<{
  studio: Studio;
  production: ProductionResponse;
  status: YoutubeStatus;
  /** Why Google sent the creator back without a channel. */
  problem: string | null;
  onStatus: (status: YoutubeStatus) => void;
  onDone: () => void;
}> = ({ studio, production, status, problem, onStatus, onDone }) => {
  const { video, exports } = production;
  const [title, setTitle] = useState(() => plain(video.title).slice(0, MAX_TITLE));
  const [description, setDescription] = useState(() => draftDescription(production));
  const [tags, setTags] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [publishAt, setPublishAt] = useState(tomorrowEvening);
  const [forKids, setForKids] = useState(false);
  const [synthetic, setSynthetic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(problem);
  useEffect(() => setError(problem), [problem]);
  const { channel } = status;

  const attempt = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    attempt(async () => {
      const { url } = await studioApi.connectYoutube(video.project_id, video.id);
      window.location.assign(url);
    });

  const alert = error ? (
    <p role="alert" className="text-sm text-err">
      {error}
    </p>
  ) : null;

  if (!channel || channel.needs_reconnect) {
    return (
      <div className="grid gap-5">
        <p className="text-[15px] leading-relaxed text-ink-secondary">
          {channel
            ? `YouTube no longer accepts uploads to ${channel.title} from Motivebox. Connect the channel again to continue.`
            : "Google asks which channel to use. Motivebox only adds the videos you send and reads the channel name. It never changes or deletes what is already there."}
        </p>
        {alert}
        <button
          type="button"
          className="mb-btn mb-btn-primary justify-self-start"
          disabled={busy || studio.readOnly}
          onClick={() => void connect()}
        >
          <YoutubeLogo size={18} weight="fill" aria-hidden="true" />
          {channel ? "Connect again" : "Connect a channel"}
        </button>
      </div>
    );
  }

  const submit = () =>
    attempt(async () => {
      const newest = exports[0];
      if (!newest) return;
      await studio.uploadToYoutube({
        asset_id: newest.asset_id,
        title: title.trim(),
        description: description.trim(),
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        privacy: visibility === "scheduled" ? "private" : visibility,
        publish_at: visibility === "scheduled" ? new Date(publishAt).toISOString() : null,
        made_for_kids: forKids,
        synthetic_media: synthetic,
      });
      onDone();
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="mb-5 flex flex-wrap items-center gap-x-3 rounded-md bg-muted px-4 py-2 text-[15px]">
        {channel.thumbnail_url ? (
          <img
            src={channel.thumbnail_url}
            alt=""
            referrerPolicy="no-referrer"
            className="size-8 rounded-full"
          />
        ) : (
          <YoutubeLogo size={24} weight="fill" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1 truncate font-semibold">{channel.title}</span>
        <button
          type="button"
          className="mb-text-btn"
          disabled={busy}
          onClick={() =>
            void attempt(async () => {
              await studioApi.disconnectYoutube(video.project_id);
              onStatus({ ...status, channel: null });
            })
          }
        >
          Disconnect
        </button>
      </div>

      <div className="mb-field">
        <div className="mb-label">
          <label htmlFor="yt-title">Title</label>
          <span className="mb-mono text-sm text-ink-secondary">
            {title.length}/{MAX_TITLE}
          </span>
        </div>
        <input
          id="yt-title"
          className="mb-input"
          required
          maxLength={MAX_TITLE}
          value={title}
          onChange={(e) => setTitle(plain(e.target.value))}
        />
      </div>
      <div className="mb-field">
        <div className="mb-label">
          <label htmlFor="yt-description">Description</label>
        </div>
        <textarea
          id="yt-description"
          className="mb-textarea"
          rows={6}
          value={description}
          onChange={(e) => setDescription(plain(e.target.value))}
        />
      </div>
      <div className="mb-field">
        <div className="mb-label">
          <label htmlFor="yt-tags">Tags</label>
        </div>
        <input
          id="yt-tags"
          className="mb-input"
          placeholder="Separate with commas"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
        />
      </div>
      <div className="mb-field grid gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-label">
            <label htmlFor="yt-visibility">Who can watch</label>
          </div>
          <select
            id="yt-visibility"
            className="mb-select"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as Visibility)}
          >
            <option value="private">Only you</option>
            <option value="unlisted">Anyone with the link</option>
            <option value="public">Everyone, right away</option>
            <option value="scheduled">Everyone, at a set time</option>
          </select>
        </div>
        {visibility === "scheduled" ? (
          <div>
            <div className="mb-label">
              <label htmlFor="yt-when">Goes public</label>
            </div>
            <input
              id="yt-when"
              type="datetime-local"
              className="mb-input"
              required
              min={localInput(new Date())}
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
            />
          </div>
        ) : null}
      </div>
      <div className="mb-field">
        <label className="mb-check">
          <input type="checkbox" checked={forKids} onChange={(e) => setForKids(e.target.checked)} />
          This video is made for children
        </label>
        <label className="mb-check">
          <input
            type="checkbox"
            checked={synthetic}
            onChange={(e) => setSynthetic(e.target.checked)}
          />
          It shows realistic people, places or events made with AI
        </label>
      </div>
      <div className="mt-5 grid gap-3">
        {alert}
        <button type="submit" className="mb-btn mb-btn-primary" disabled={busy || studio.readOnly}>
          {visibility === "public" ? "Upload and publish" : "Upload"}
        </button>
      </div>
    </form>
  );
};

/** Where the last upload is, with the way to its settings. */
export const LastUpload: React.FC<{
  upload: NonNullable<ProductionResponse["youtube"]>;
}> = ({ upload }) => {
  const waits = upload.publish_at && new Date(upload.publish_at) > new Date();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
      <p className="text-ink-secondary">
        {waits
          ? `On ${upload.channel_title}, public ${new Date(upload.publish_at!).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}`
          : `On ${upload.channel_title}`}
      </p>
      <p className="flex gap-4">
        {[
          { href: upload.watch_url, text: "Watch" },
          { href: upload.edit_url, text: "Details" },
        ].map(({ href, text }) => (
          <a
            key={text}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent-text hover:underline"
          >
            {text} <ArrowSquareOut size={14} aria-hidden="true" />
            <span className="sr-only">on YouTube</span>
          </a>
        ))}
      </p>
    </div>
  );
};
