import React, { useState } from "react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { MovingCover } from "./MovingCover.js";

/** A cover with a title under it. The cover moves while the pointer is on it. */
export const EpisodeCard: React.FC<{
  title: string;
  note: string;
  cover: SceneDocumentV1 | null;
  color: string;
  assetUrls: Record<string, string>;
  /** A cover as wide as the video, for lists of wide videos alone. */
  wide?: boolean;
  menu?: React.ReactNode;
  onOpen: () => void;
}> = ({ title, note, cover, color, assetUrls, wide, menu, onOpen }) => {
  const [playing, setPlaying] = useState(false);
  return (
    <li className="relative">
      <button
        type="button"
        className="mb-cover"
        onClick={onOpen}
        onPointerEnter={(e) => setPlaying(e.pointerType === "mouse")}
        onPointerLeave={() => setPlaying(false)}
      >
        <span
          className="mb-cover-art"
          data-wide={wide}
          style={{ background: cover?.style_tokens.surface_color ?? color }}
        >
          {cover ? (
            <MovingCover document={cover} assetUrls={assetUrls} playing={playing} />
          ) : (
            <span
              aria-hidden="true"
              className="self-start p-5 font-display text-[clamp(20px,2vw,28px)] leading-[1.05] font-extrabold tracking-[-0.03em] text-night"
            >
              {title}
            </span>
          )}
        </span>
        <span className="mt-3 line-clamp-2 pr-9 text-[15px] leading-snug font-bold">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-secondary">{note}</span>
      </button>
      {menu ? <div className="mb-cover-menu">{menu}</div> : null}
    </li>
  );
};
