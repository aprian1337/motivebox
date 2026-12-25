import React, { useCallback, useRef, useState } from "react";
import type { PlayerRef } from "@remotion/player";
import { CaretDown, List } from "@phosphor-icons/react";
import { useDismiss } from "@motivebox/ui";
import { clockText, type Chapter } from "../../lib/chapters.js";
import { usePlayerFrame } from "../../lib/usePlayer.js";
import { t } from "../../lib/i18n.js";

/** The chapter on screen, and a list to jump to another one. */
export const ChapterMenu: React.FC<{
  chapters: Chapter[];
  player: PlayerRef | null;
  fps: number;
  onPick: (chapter: Chapter) => void;
}> = ({ chapters, player, fps, onPick }) => {
  const ms = (usePlayerFrame(player) / fps) * 1000;
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);
  useDismiss(root, open, close);
  const now = chapters.filter((chapter) => chapter.startMs <= ms + 1).length - 1;

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={button}
        type="button"
        className="tl-chapter-btn"
        aria-label={t("Chapter: {v}", { v: chapters[now]?.title ?? "" })}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <List size={18} className="tl-chapter-icon" aria-hidden="true" />
        <span className="truncate">{chapters[now]?.title}</span>
        <CaretDown size={13} weight="bold" aria-hidden="true" />
      </button>
      {open ? (
        <div role="menu" aria-label={t("Chapters")} className="mb-menu tl-chapter-menu">
          {chapters.map((chapter, i) => (
            <button
              key={chapter.sceneId}
              type="button"
              role="menuitem"
              autoFocus={i === Math.max(0, now)}
              aria-current={i === now ? "true" : undefined}
              onClick={() => {
                setOpen(false);
                onPick(chapter);
              }}
              onKeyDown={(e) => {
                const step = { ArrowDown: "nextElementSibling", ArrowUp: "previousElementSibling" }[
                  e.key
                ] as "nextElementSibling" | "previousElementSibling" | undefined;
                if (!step) return;
                e.preventDefault();
                (e.currentTarget[step] as HTMLElement | null)?.focus();
              }}
            >
              <span className="mb-mono">{clockText(chapter.startMs)}</span>
              <span className="truncate">{chapter.title}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};
