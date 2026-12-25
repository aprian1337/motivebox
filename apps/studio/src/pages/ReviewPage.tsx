import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { Pause, Play, SealCheck } from "@phosphor-icons/react";
import { BrandMark } from "@motivebox/ui";
import { MotiveboxComposition, calculateDurationInFrames } from "@motivebox/compositions";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { AccountLayout, FormError } from "../components/AccountLayout.js";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { ReviewNote } from "../components/ReviewNote.js";
import { studioApi, type ReviewNote as Note, type SharedEpisode } from "../lib/api.js";
import { DEFAULT_BGM_ASSET_URLS } from "../lib/audioCatalog.js";
import { usePlayerFrame, usePlaying } from "../lib/usePlayer.js";
import { moment } from "../lib/useReview.js";
import { useSubmit } from "../lib/useSubmit.js";
import { t, tx } from "../lib/i18n.js";

const NAME_KEY = "motivebox_reviewer";

const storedName = () => {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
};

/** Play, scrub, and a dot for every note at its moment. */
const Controls: React.FC<{
  player: PlayerRef | null;
  fps: number;
  frames: number;
  notes: Note[];
  onSeek: (ms: number) => void;
}> = ({ player, fps, frames, notes, onSeek }) => {
  const frame = usePlayerFrame(player);
  const playing = usePlaying(player);
  const total = (frames / fps) * 1000;
  const ms = (frame / fps) * 1000;
  return (
    <div className="flex w-full items-center gap-4">
      <button
        type="button"
        className="tl-play shrink-0"
        aria-label={playing ? t("Pause") : t("Play")}
        onClick={() => player?.toggle()}
      >
        {playing ? <Pause size={18} weight="fill" /> : <Play size={18} weight="fill" />}
      </button>
      <div className="review-line">
        <input
          type="range"
          aria-label={t("Position")}
          aria-valuetext={moment(ms)}
          min={0}
          max={Math.round(total)}
          step={100}
          value={Math.min(ms, total)}
          onChange={(e) => onSeek(Number(e.target.value))}
        />
        {notes.map((note) =>
          note.at_ms !== null && note.at_ms !== undefined && note.at_ms < total ? (
            <i key={note.id} style={{ left: `${(note.at_ms / total) * 100}%` }} />
          ) : null
        )}
      </div>
      <span className="mb-mono text-sm whitespace-nowrap text-ink-secondary">
        <span className="text-ink">{moment(ms)}</span> / {moment(total)}
      </span>
    </div>
  );
};

const NoteForm: React.FC<{
  token: string;
  episode: SharedEpisode;
  player: PlayerRef | null;
  onNotes: (notes: Note[]) => void;
}> = ({ token, episode, player, onNotes }) => {
  const [author, setAuthor] = useState(storedName);
  const [body, setBody] = useState("");
  /** Set when the person starts to write, which also stops the video there. */
  const [atMs, setAtMs] = useState<number | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  const leave = async (kind: "note" | "approved") => {
    const notes = await studioApi.leaveNote(token, {
      author,
      kind,
      body,
      at_ms: kind === "note" || body.trim() ? atMs : null,
      scene_revision: episode.scene_revision,
    });
    try {
      window.localStorage.setItem(NAME_KEY, author.trim());
    } catch {
      // The name is only a convenience.
    }
    onNotes(notes);
    setBody("");
    setAtMs(null);
  };
  const kind = useRef<"note" | "approved">("note");
  const form = useSubmit(
    () => leave(kind.current),
    () => undefined
  );

  return (
    <form onSubmit={form.onSubmit}>
      <div className="mb-field">
        <label className="mb-label" htmlFor="reviewer">
          {t("Your name")}
        </label>
        <input
          id="reviewer"
          className="mb-input"
          autoComplete="name"
          required
          maxLength={60}
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
        />
      </div>
      <label className="mb-label" htmlFor="note">
        {t("Note")}
        <span>{atMs === null ? t("At the playhead") : t("At {atMs}", { atMs: moment(atMs) })}</span>
      </label>
      <textarea
        ref={field}
        id="note"
        className="mb-textarea"
        maxLength={2000}
        value={body}
        onFocus={() => {
          if (body) return;
          player?.pause();
          setAtMs(
            Math.round(
              ((player?.getCurrentFrame() ?? 0) / episode.scene_document.canvas.fps) * 1000
            )
          );
        }}
        onChange={(e) => setBody(e.target.value)}
      />
      <FormError error={form.error} />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="submit"
          className="mb-btn mb-btn-lg"
          disabled={form.busy || !body.trim()}
          onClick={() => (kind.current = "note")}
        >
          {t("Send note")}
        </button>
        <button
          type="submit"
          className="mb-btn mb-btn-primary mb-btn-lg"
          disabled={form.busy}
          onClick={() => (kind.current = "approved")}
        >
          <SealCheck size={18} weight="bold" aria-hidden="true" />
          {t("Approve")}
        </button>
      </div>
    </form>
  );
};

/** What a client or colleague sees: the episode as it is now, and room to say something about it. */
export const ReviewPage: React.FC<{ token: string }> = ({ token }) => {
  const [episode, setEpisode] = useState<SharedEpisode | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [player, setPlayer] = useState<PlayerRef | null>(null);

  useEffect(() => {
    studioApi
      .sharedEpisode(token)
      .then(setEpisode)
      .catch((err: Error) => setProblem(err.message));
  }, [token]);

  const document = episode?.scene_document;
  const inputProps = useMemo(
    () => ({
      document: document as SceneDocumentV1,
      assetUrls: { ...DEFAULT_BGM_ASSET_URLS, ...episode?.asset_urls },
      includeAudioPreview: true,
    }),
    [document, episode?.asset_urls]
  );
  const seek = useCallback(
    (ms: number) => player?.seekTo(Math.round((ms / 1000) * (document?.canvas.fps ?? 30))),
    [document, player]
  );

  if (problem) {
    return (
      <AccountLayout
        title={t("Nothing to watch")}
        intro={`${problem.charAt(0).toUpperCase()}${problem.slice(1)}.`}
        color="var(--color-film-pink)"
        expression="surprised"
      >
        <a href="/" className="mb-btn mb-btn-lg">
          {t("What is Motivebox?")}
        </a>
      </AccountLayout>
    );
  }
  if (!episode || !document) {
    return (
      <p role="status" className="grid min-h-dvh place-items-center text-ink-secondary">
        {t("Opening the episode...")}
      </p>
    );
  }

  const { fps, width, height } = document.canvas;
  const frames = calculateDurationInFrames(document);
  const approved = episode.notes.some((n) => n.kind === "approved" && !n.outdated);

  return (
    <div className="review">
      <main className="review-stage">
        <div className="ed-viewport !m-0">
          <div className="ed-frame" data-aspect={width > height ? "16:9" : "9:16"}>
            <ErrorBoundary title={t("The video could not be shown.")}>
              <Player
                ref={setPlayer}
                component={MotiveboxComposition}
                inputProps={inputProps}
                initialFrame={45}
                durationInFrames={frames}
                fps={fps}
                compositionWidth={width}
                compositionHeight={height}
                acknowledgeRemotionLicense
                clickToPlay
                style={{ width: "100%", height: "100%" }}
              />
            </ErrorBoundary>
          </div>
        </div>
        <Controls
          player={player}
          fps={fps}
          frames={frames}
          notes={episode.notes.filter((n) => !n.resolved_at)}
          onSeek={seek}
        />
      </main>
      <aside className="review-side" aria-label={t("Notes")}>
        <h1 className="font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.035em]">
          {episode.title}
        </h1>
        <p className="mt-2 mb-7 text-[15px] text-ink-secondary">
          {approved
            ? t("This version is approved.")
            : t("{workspacename} would like to know what you think.", {
                workspacename: episode.workspace_name,
              })}
        </p>
        <NoteForm
          token={token}
          episode={episode}
          player={player}
          onNotes={(notes) => setEpisode({ ...episode, notes })}
        />
        {episode.notes.length > 0 ? (
          <ul className="mt-8" aria-label={t("Notes so far")}>
            {[...episode.notes].reverse().map((note) => (
              <ReviewNote key={note.id} note={note} onSeek={seek}>
                {note.resolved_at ? (
                  <p className="mt-1 text-sm font-semibold text-ok">{t("Done")}</p>
                ) : null}
              </ReviewNote>
            ))}
          </ul>
        ) : null}
        <a
          href="/"
          className="mt-auto inline-flex items-center gap-2 pt-10 text-sm text-ink-secondary"
        >
          {tx("{brandmark} Made with motivebox", { brandmark: <BrandMark size={14} /> })}
        </a>
      </aside>
    </div>
  );
};
