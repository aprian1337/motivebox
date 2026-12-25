import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type {
  CaptionStyle,
  CaptionTrack,
  SceneSpec,
  StyleTokens,
  WordCue,
} from "@motivebox/contracts";
import {
  getReadableInk,
  isCaptionsHiddenAtMs,
  mixHex,
  readableOn,
  resolveActiveCaptionWindow,
  sceneTokens,
} from "./motion.js";

export interface CaptionOverlayProps {
  captions: CaptionTrack;
  styleTokens: StyleTokens;
  scenes?: readonly SceneSpec[];
  /** Whether the corner above captions at the top is taken. */
  hasLogo?: boolean;
}

const SIDE = 64;

/** How the letters of a style are set. What moves is in `drawWord`. */
const LOOKS: Record<
  CaptionStyle,
  {
    /** Times the usual size. */
    size: number;
    weight: number;
    padding: string;
    tracking: string;
    uppercase?: boolean;
    /** Set in the text face of the identity, not in its display face. */
    body?: boolean;
  }
> = {
  word_highlight_pill: { size: 1, weight: 600, padding: "4px 14px", tracking: "-0.02em" },
  kinetic_pop: { size: 1, weight: 600, padding: "4px 14px", tracking: "-0.02em" },
  clean_subtitle_bar: {
    size: 1,
    weight: 600,
    padding: "2px 9px",
    tracking: "-0.02em",
    body: true,
  },
  karaoke_fill: { size: 1.06, weight: 700, padding: "4px 11px", tracking: "-0.02em" },
  marker_swipe: { size: 1, weight: 600, padding: "4px 13px", tracking: "-0.02em" },
  word_by_word: { size: 1.12, weight: 700, padding: "4px 11px", tracking: "-0.025em" },
  bold_impact: {
    size: 1.3,
    weight: 800,
    padding: "2px 12px",
    tracking: "-0.02em",
    uppercase: true,
  },
  soft_cinema: { size: 0.86, weight: 500, padding: "2px 7px", tracking: "0", body: true },
};

/**
 * Word-level animated caption overlay honoring Reels/Shorts/TikTok safe zones,
 * per-scene hide_captions toggles, chunk sizing, font scaling, vertical position,
 * and per-word emphasis highlighting.
 */
export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  captions,
  styleTokens: episodeTokens,
  scenes,
  hasLogo = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const styleTokens = sceneTokens(
    scenes?.find((s) => currentMs >= s.start_ms && currentMs < s.start_ms + s.duration_ms),
    episodeTokens
  );

  if (scenes && isCaptionsHiddenAtMs(scenes, currentMs)) {
    return null;
  }

  const chunkSize = Math.min(6, Math.max(1, captions.max_words_per_chunk ?? 4));
  const activeWindow = resolveActiveCaptionWindow(captions.words, currentMs, chunkSize);
  if (!activeWindow) {
    return null;
  }

  const isVertical = width <= 1200;
  const look = LOOKS[captions.style];
  const scalePct = Math.min(130, Math.max(80, captions.font_scale_pct ?? 100));
  const wanted = ((isVertical ? 64 : 48) * scalePct * look.size) / 100;
  const shown = (word: string) => (look.uppercase ? word.toLocaleUpperCase() : word);
  // One long word must not run out of the frame.
  const longest = Math.max(...activeWindow.words.map(({ word }) => shown(word).length));
  const room = (width - 2 * SIDE) * 0.94;
  const fontSize = Math.round(Math.min(wanted, room / (longest * (look.uppercase ? 0.74 : 0.62))));

  const position = captions.position ?? "bottom";
  const verticalStyle: React.CSSProperties =
    position === "top"
      ? // Below the strip where the logo is.
        { top: hasLogo ? (isVertical ? 200 : 104) : isVertical ? 148 : 84 }
      : position === "center"
        ? { top: "50%", transform: "translateY(-50%)" }
        : { bottom: Math.max(80, captions.safe_bottom_px) };

  const { surface_color: surface, text_primary: ink, highlight_accent, brand_accent } = styleTokens;
  // The accents as letters. As a fill behind a word they stay what they are.
  const loud = readableOn(highlight_accent, surface, ink);
  const spoken = readableOn(brand_accent, surface, ink);
  // Tight outline in the surface colour: readable over any scene without boxing every word.
  const outline: React.CSSProperties = {
    WebkitTextStroke: `${Math.round(fontSize * 0.2)}px ${surface}`,
    paintOrder: "stroke fill",
  };
  const glow = `0 0 ${Math.round(fontSize * 0.12)}px ${surface}, 0 2px ${Math.round(fontSize * 0.5)}px ${surface}`;
  const frameOf = (ms: number) => Math.round((ms / 1000) * fps);
  const lineStart = frameOf(activeWindow.words[0].start_ms);

  const drawWord = (cue: WordCue, idx: number): React.ReactNode => {
    const word = shown(cue.word);
    const isActive = idx === activeWindow.activeIndex;
    const emphasized = Boolean(cue.emphasis);
    const pop = spring({
      frame: Math.max(0, frame - frameOf(cue.start_ms)),
      fps,
      config: { damping: 14, stiffness: 260, mass: 0.6 },
    });
    // How much of the word has been said.
    const said = interpolate(
      currentMs,
      [cue.start_ms, Math.max(cue.start_ms + 1, cue.end_ms)],
      [0, 1],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }
    );
    const base: React.CSSProperties = {
      display: "inline-block",
      position: "relative",
      fontSize,
      // Same box in every state, so the line never reflows as the highlight moves.
      padding: look.padding,
      borderRadius: 6,
    };

    switch (captions.style) {
      case "word_highlight_pill":
      case "kinetic_pop": {
        const highlight = isActive && captions.style === "word_highlight_pill";
        const fill = emphasized ? highlight_accent : brand_accent;
        return (
          <span
            style={{
              ...base,
              backgroundColor: highlight ? fill : undefined,
              // The ring keeps the highlight visible on scenes painted in the accent itself.
              boxShadow: highlight ? `0 0 0 6px ${surface}` : undefined,
              zIndex: highlight ? 1 : undefined,
              color: highlight ? getReadableInk(fill) : emphasized || isActive ? loud : ink,
              transform:
                isActive && !highlight
                  ? `scale(${interpolate(pop, [0, 1], [0.86, 1.12]).toFixed(4)})`
                  : undefined,
              ...(highlight ? {} : outline),
            }}
          >
            {word}
          </span>
        );
      }
      case "clean_subtitle_bar":
        return (
          <span
            style={{
              ...base,
              color: emphasized ? loud : isActive ? ink : mixHex(surface, ink, 0.72),
            }}
          >
            {word}
          </span>
        );
      case "karaoke_fill":
        return (
          <span style={{ ...base, color: ink, ...outline }}>
            {word}
            <span
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                padding: look.padding,
                color: emphasized ? loud : spoken,
                WebkitTextStroke: "0",
                clipPath: `inset(-10% ${((1 - said) * 100).toFixed(2)}% -10% 0)`,
              }}
            >
              {word}
            </span>
          </span>
        );
      case "marker_swipe": {
        // The marker is faster than the voice, so a word is covered while it is heard.
        const swept = Easing.out(Easing.cubic)(Math.min(1, said * 2.4));
        const fill = emphasized ? highlight_accent : brand_accent;
        return (
          <span style={{ ...base, color: ink, ...outline }}>
            {word}
            <span
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                padding: look.padding,
                color: getReadableInk(fill),
                backgroundColor: fill,
                WebkitTextStroke: "0",
                // Slanted like the tip of a marker.
                clipPath: `polygon(0 8%, ${(swept * 100).toFixed(2)}% 0, ${(swept * 100 - 4 * swept).toFixed(2)}% 100%, 0 94%)`,
              }}
            >
              {word}
            </span>
          </span>
        );
      }
      case "word_by_word":
        return (
          <span
            style={{
              ...base,
              ...outline,
              color: emphasized ? loud : ink,
              visibility: idx <= activeWindow.activeIndex ? "visible" : "hidden",
              transform: `translateY(${((1 - pop) * fontSize * 0.34).toFixed(2)}px) scale(${interpolate(pop, [0, 1], [0.8, 1]).toFixed(4)})`,
              opacity: Math.min(1, pop * 2),
            }}
          >
            {word}
          </span>
        );
      case "bold_impact":
        return (
          <span
            style={{
              ...base,
              ...outline,
              color: emphasized ? loud : isActive ? spoken : ink,
              zIndex: isActive ? 1 : undefined,
              transform: isActive
                ? `scale(${interpolate(pop, [0, 1], [0.9, 1.08]).toFixed(4)}) rotate(${((1 - pop) * -3).toFixed(2)}deg)`
                : undefined,
            }}
          >
            {word}
          </span>
        );
      case "soft_cinema":
        return (
          <span style={{ ...base, color: emphasized ? loud : ink, textShadow: glow }}>{word}</span>
        );
    }
  };

  return (
    <div
      style={{
        position: "absolute",
        left: SIDE,
        right: SIDE,
        ...verticalStyle,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        pointerEvents: "none",
        zIndex: 40,
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          maxWidth: "94%",
          fontFamily: look.body ? styleTokens.font_body : styleTokens.font_display,
          fontWeight: look.weight,
          letterSpacing: look.tracking,
          lineHeight: 1.16,
          ...(captions.style === "clean_subtitle_bar"
            ? { backgroundColor: surface, borderRadius: 6, padding: "14px 20px" }
            : {}),
          ...(captions.style === "soft_cinema"
            ? {
                opacity: interpolate(frame, [lineStart, lineStart + fps * 0.25], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
              }
            : {}),
        }}
      >
        {activeWindow.words.map((cue, idx) => (
          <React.Fragment key={`${cue.start_ms}-${idx}`}>{drawWord(cue, idx)}</React.Fragment>
        ))}
      </div>
    </div>
  );
};
