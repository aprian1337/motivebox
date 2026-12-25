import React, { useEffect, useState } from "react";
import { ArrowSquareOut, YoutubeLogo } from "@phosphor-icons/react";
import {
  studioApi,
  type ProductionResponse,
  type PublishingResponse,
  type YoutubeDetails,
  type YoutubeStatus,
} from "../lib/api.js";
import { descriptionOf, plain } from "../lib/description.js";
import type { Studio } from "../lib/useStudio.js";
import { dateLocale, t, tx } from "../lib/i18n.js";

type Visibility = YoutubeDetails["privacy"] | "scheduled";

const MAX_TITLE = 100;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));
/** What `datetime-local` wants: local time without a zone. */
const localInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

const tomorrowEvening = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(19, 0, 0, 0);
  return localInput(date);
};

/** The channel this project uploads to, and the page of the next video. */
export const YoutubeUpload: React.FC<{
  studio: Studio;
  production: ProductionResponse;
  /** What the Publish page has for it. */
  publishing: PublishingResponse;
  status: YoutubeStatus;
  /** Why Google sent the creator back without a channel. */
  problem: string | null;
  onStatus: (status: YoutubeStatus) => void;
  onDone: () => void;
}> = ({ studio, production, publishing, status, problem, onStatus, onDone }) => {
  const { video, exports } = production;
  const [title, setTitle] = useState(() => plain(video.title).slice(0, MAX_TITLE));
  const [description, setDescription] = useState(() => descriptionOf(production, publishing));
  const [tags, setTags] = useState(() => (publishing.kit?.tags ?? []).join(", "));
  const [visibility, setVisibility] = useState<Visibility>("private");
  const [publishAt, setPublishAt] = useState(tomorrowEvening);
  const [forKids, setForKids] = useState(false);
  const { disclosure, findings } = publishing.readiness;
  const [synthetic, setSynthetic] = useState(disclosure.needed);
  const wide = production.video.aspect_ratio === "16:9";
  const thumbnail = wide ? publishing.thumbnail : null;
  const [withThumbnail, setWithThumbnail] = useState(true);
  const open = findings.filter((f) => f.level === "fix" && !f.accepted).length;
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
            ? t(
                "YouTube no longer accepts uploads to {title} from Motivebox. Connect the channel again to continue.",
                { title: channel.title }
              )
            : t(
                "Google asks which channel to use. Motivebox only adds the videos you send and reads the channel name. It never changes or deletes what is already there."
              )}
        </p>
        {alert}
        <button
          type="button"
          className="mb-btn mb-btn-primary justify-self-start"
          disabled={busy || studio.readOnly}
          onClick={() => void connect()}
        >
          <YoutubeLogo size={18} weight="fill" aria-hidden="true" />
          {channel ? t("Connect again") : t("Connect a channel")}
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
        thumbnail: Boolean(thumbnail) && withThumbnail,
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
          {t("Disconnect")}
        </button>
      </div>

      <div className="mb-field">
        <div className="mb-label">
          <label htmlFor="yt-title">{t("Title")}</label>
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
          <label htmlFor="yt-description">{t("Description")}</label>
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
          <label htmlFor="yt-tags">{t("Tags")}</label>
        </div>
        <input
          id="yt-tags"
          className="mb-input"
          placeholder={t("Separate with commas")}
          value={tags}
          onChange={(e) => setTags(e.target.value)}
        />
      </div>
      <div className="mb-field grid gap-4 sm:grid-cols-2">
        <div>
          <div className="mb-label">
            <label htmlFor="yt-visibility">{t("Who can watch")}</label>
          </div>
          <select
            id="yt-visibility"
            className="mb-select"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as Visibility)}
          >
            <option value="private">{t("Only you")}</option>
            <option value="unlisted">{t("Anyone with the link")}</option>
            <option value="public">{t("Everyone, right away")}</option>
            <option value="scheduled">{t("Everyone, at a set time")}</option>
          </select>
        </div>
        {visibility === "scheduled" ? (
          <div>
            <div className="mb-label">
              <label htmlFor="yt-when">{t("Goes public")}</label>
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
      {thumbnail ? (
        <label className="mb-check mb-field gap-4">
          <input
            type="checkbox"
            checked={withThumbnail}
            onChange={(e) => setWithThumbnail(e.target.checked)}
          />
          <img src={thumbnail.url} alt="" className="w-32 rounded-sm" />
          {t("Send this thumbnail along")}
        </label>
      ) : null}
      <div className="mb-field">
        <label className="mb-check">
          <input type="checkbox" checked={forKids} onChange={(e) => setForKids(e.target.checked)} />
          {t("This video is made for children")}
        </label>
        <label className="mb-check">
          <input
            type="checkbox"
            checked={synthetic}
            onChange={(e) => setSynthetic(e.target.checked)}
          />
          {t("It shows realistic people, places or events made with AI")}
        </label>
        <p className="text-sm text-ink-secondary">
          {disclosure.needed
            ? t("Ticked, because AI made the moving pictures in {sceneids} {v}.", {
                sceneids: disclosure.scene_ids.length,
                v: disclosure.scene_ids.length === 1 ? t("scene") : t("scenes"),
              })
            : t(
                "Drawings and real footage do not need this. Tick it if you added something that does."
              )}
        </p>
      </div>
      <div className="mt-5 grid gap-3">
        {open > 0 ? (
          <p className="text-sm text-warn">
            {tx("The check on the Publish page still has {open} {v} to change.", {
              open,
              v: open === 1 ? t("thing") : t("things"),
            })}
          </p>
        ) : null}
        {alert}
        <button type="submit" className="mb-btn mb-btn-primary" disabled={busy || studio.readOnly}>
          {visibility === "public" ? t("Upload and publish") : t("Upload")}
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
  // The name is forgotten when the channel is disconnected.
  const channeltitle = upload.channel_title ?? "YouTube";
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
      <p className="text-ink-secondary">
        {waits
          ? t("On {channeltitle}, public {toLocaleString}", {
              channeltitle,
              toLocaleString: new Date(upload.publish_at!).toLocaleString(dateLocale(), {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            })
          : t("On {channeltitle}", { channeltitle })}
      </p>
      <p className="flex gap-4">
        {[
          { href: upload.watch_url, text: t("Watch") },
          { href: upload.edit_url, text: t("Details") },
        ].map(({ href, text }) => (
          <a
            key={text}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent-text hover:underline"
          >
            {text} <ArrowSquareOut size={14} aria-hidden="true" />
            <span className="sr-only">{t("on YouTube")}</span>
          </a>
        ))}
      </p>
    </div>
  );
};
