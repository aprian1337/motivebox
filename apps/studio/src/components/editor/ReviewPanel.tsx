import React, { useState } from "react";
import type { PlayerRef } from "@remotion/player";
import { Check, Copy } from "@phosphor-icons/react";
import { ConfirmDialog, Menu } from "@motivebox/ui";
import { studioApi } from "../../lib/api.js";
import { usePlayerFrame } from "../../lib/usePlayer.js";
import { moment, type Review } from "../../lib/useReview.js";
import { shortDate } from "../PublishForm.js";
import { ReviewNote } from "../ReviewNote.js";

const LinkBox: React.FC<{
  link: { url: string; last_opened_at?: string | null };
  onClose: () => void;
}> = ({ link, onClose }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <label className="mb-label" htmlFor="review-link">
        Anyone with this link can watch
      </label>
      <div className="flex gap-1.5">
        <input
          id="review-link"
          className="mb-input min-w-0 flex-1 !text-sm"
          readOnly
          value={link.url}
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          type="button"
          className="mb-btn"
          onClick={() =>
            void navigator.clipboard.writeText(link.url).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          <span role="status">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <p className="mt-2 flex flex-wrap items-center justify-between gap-x-3 text-sm text-ink-secondary">
        {link.last_opened_at ? `Last opened ${shortDate(link.last_opened_at)}` : "Not opened yet"}
        <button type="button" className="mb-text-btn" onClick={onClose}>
          Close the link
        </button>
      </p>
    </div>
  );
};

/** Shows the playhead while it moves, so only this button follows it. */
const Send: React.FC<{ player: PlayerRef | null; fps: number; busy: boolean; off: boolean }> = ({
  player,
  fps,
  busy,
  off,
}) => {
  const ms = (usePlayerFrame(player) / fps) * 1000;
  return (
    <button type="submit" className="mb-btn mt-2 w-full" disabled={busy || off}>
      {busy ? "Adding..." : `Add a note at ${moment(ms)}`}
    </button>
  );
};

/** What clients and colleagues say about the episode, and the link that lets them. */
export const ReviewPanel: React.FC<{
  videoId: string;
  review: Review;
  player: PlayerRef | null;
  fps: number;
  readOnly: boolean;
  onSeek: (ms: number) => void;
}> = ({ videoId, review: { review, error, change }, player, fps, readOnly, onSeek }) => {
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [showDone, setShowDone] = useState(false);

  if (!review) {
    return (
      <p role={error ? "alert" : "status"} className="text-sm text-ink-secondary">
        {error ?? "Loading..."}
      </p>
    );
  }
  const attempt = async (request: Promise<typeof review>) => {
    setBusy(true);
    const done = await change(request);
    setBusy(false);
    return done;
  };
  const done = review.notes.filter((n) => n.resolved_at);
  const shown = showDone ? review.notes : review.notes.filter((n) => !n.resolved_at);

  return (
    <div className="grid gap-6">
      {review.link ? (
        <LinkBox link={review.link} onClose={() => setClosing(true)} />
      ) : (
        <div>
          <p className="text-[15px] leading-relaxed text-ink-secondary">
            Send a link to a client or a colleague. They watch the episode as it is now and leave
            notes, without an account.
          </p>
          <button
            type="button"
            className="mb-btn mt-4 w-full"
            disabled={busy || readOnly}
            onClick={() => void attempt(studioApi.openReviewLink(videoId))}
          >
            Make a review link
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-err">
          {error}
        </p>
      ) : null}

      {review.link || review.notes.length > 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const at_ms = Math.round(((player?.getCurrentFrame() ?? 0) / fps) * 1000);
            void attempt(studioApi.addReviewNote(videoId, { body: text, at_ms })).then(
              (ok) => ok && setText("")
            );
          }}
        >
          <textarea
            aria-label="Your note"
            className="mb-textarea"
            placeholder="Answer, or point something out"
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <Send player={player} fps={fps} busy={busy} off={readOnly || !text.trim()} />
        </form>
      ) : null}

      {shown.length > 0 ? (
        <ul aria-label="Notes">
          {shown.map((note) => (
            <ReviewNote key={note.id} note={note} onSeek={onSeek}>
              <div>
                {note.kind === "note" ? (
                  <button
                    type="button"
                    className="mb-text-btn"
                    disabled={busy || readOnly}
                    onClick={() =>
                      void attempt(studioApi.resolveReviewNote(videoId, note.id, !note.resolved_at))
                    }
                  >
                    {note.resolved_at ? "Open again" : "Mark as done"}
                  </button>
                ) : null}
                <div className="absolute top-2 right-0">
                  <Menu
                    label={`More for the note of ${note.author}`}
                    items={[
                      {
                        label: "Delete",
                        danger: true,
                        onSelect: () => void attempt(studioApi.deleteReviewNote(videoId, note.id)),
                      },
                    ]}
                  />
                </div>
              </div>
            </ReviewNote>
          ))}
        </ul>
      ) : review.link && done.length === 0 ? (
        <p className="text-sm text-ink-secondary">No notes yet. You get an email when one comes.</p>
      ) : null}
      {done.length > 0 ? (
        <button
          type="button"
          className="mb-text-btn justify-self-start"
          aria-expanded={showDone}
          onClick={() => setShowDone((s) => !s)}
        >
          {showDone ? "Hide what is done" : `Show ${done.length} done`}
        </button>
      ) : null}

      <ConfirmDialog
        open={closing}
        onOpenChange={() => setClosing(false)}
        title="Close the review link?"
        body="It stops working for everyone who has it. The notes stay here."
        action="Close the link"
        onConfirm={async () => {
          await change(studioApi.closeReviewLink(videoId));
        }}
      />
    </div>
  );
};
