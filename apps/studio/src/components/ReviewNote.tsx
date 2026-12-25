import React from "react";
import { SealCheck } from "@phosphor-icons/react";
import type { ReviewNote as Note } from "../lib/api.js";
import { moment } from "../lib/useReview.js";
import { dateLocale, t } from "../lib/i18n.js";

const when = (iso: string) =>
  new Date(iso).toLocaleString(dateLocale(), { dateStyle: "medium", timeStyle: "short" });

/** One note, for the person who wrote it and for the people who work on the episode. */
export const ReviewNote: React.FC<{
  note: Note;
  onSeek: (ms: number) => void;
  children?: React.ReactNode;
}> = ({ note, onSeek, children }) => (
  <li className="relative border-t border-line py-4 first:border-t-0">
    <p className="flex flex-wrap items-baseline gap-x-2 pr-10 text-[15px]">
      <strong>{note.author}</strong>
      {note.kind === "approved" ? (
        <span className="inline-flex items-center gap-1 self-center font-semibold text-ok">
          <SealCheck size={18} weight="fill" aria-hidden="true" />
          {t("Approved")}
        </span>
      ) : null}
      <time className="text-sm text-ink-muted" dateTime={note.created_at}>
        {when(note.created_at)}
      </time>
    </p>
    {note.body ? (
      <p className="mt-1 text-[15px] leading-relaxed break-words whitespace-pre-line">
        {note.at_ms !== null && note.at_ms !== undefined ? (
          <button
            type="button"
            className="mb-moment"
            aria-label={t("Go to {atms}", { atms: moment(note.at_ms) })}
            onClick={() => onSeek(note.at_ms ?? 0)}
          >
            {moment(note.at_ms)}
          </button>
        ) : null}
        {note.body}
      </p>
    ) : null}
    {note.outdated ? (
      <p className="mt-1 text-sm text-ink-secondary">{t("About an earlier version")}</p>
    ) : null}
    {children}
  </li>
);
