import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CaptionTrack, SceneSpec, StyleTokens } from "@motivebox/contracts";
import {
  getReadableInk,
  isCaptionsHiddenAtMs,
  mixHex,
  resolveActiveCaptionWindow,
  sceneTokens,
} from "./motion.js";

export interface CaptionOverlayProps {
  captions: CaptionTrack;
  styleTokens: StyleTokens;
  scenes?: readonly SceneSpec[];
}

/**
 * Word-level animated caption overlay honoring Reels/Shorts/TikTok safe zones,
 * per-scene hide_captions toggles, chunk sizing, font scaling, vertical position,
 * and per-word emphasis highlighting.
 */
export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  captions,
  styleTokens: episodeTokens,
  scenes,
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
  const scalePct = Math.min(130, Math.max(80, captions.font_scale_pct ?? 100));
  const baseFontSize = isVertical ? 64 : 48;
  const fontSize = Math.round((baseFontSize * scalePct) / 100);

  const position = captions.position ?? "bottom";
  const verticalStyle: React.CSSProperties =
    position === "top"
      ? { top: isVertical ? 148 : 84 }
      : position === "center"
        ? { top: "50%", transform: "translateY(-50%)" }
        : { bottom: Math.max(80, captions.safe_bottom_px) };

  const containerStyle: React.CSSProperties = {
    position: "absolute",
    left: 64,
    right: 64,
    ...verticalStyle,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    pointerEvents: "none",
    zIndex: 40,
  };

  const { surface_color: surface, text_primary: ink } = styleTokens;
  const isBar = captions.style === "clean_subtitle_bar";
  // Tight outline in the surface colour: readable over any scene without boxing every word.
  const outline: React.CSSProperties = {
    WebkitTextStroke: `${Math.round(fontSize * 0.2)}px ${surface}`,
    paintOrder: "stroke fill",
  };

  return (
    <div style={containerStyle}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          maxWidth: "94%",
          fontFamily: isBar ? styleTokens.font_body : styleTokens.font_display,
          fontWeight: 600,
          letterSpacing: "-0.02em",
          lineHeight: 1.16,
          ...(isBar ? { backgroundColor: surface, borderRadius: 6, padding: "14px 20px" } : {}),
        }}
      >
        {activeWindow.words.map((cue, idx) => {
          const isActive = idx === activeWindow.activeIndex;
          const isEmphasized = Boolean(cue.emphasis);
          const highlight = isActive && captions.style === "word_highlight_pill";
          const fill = isEmphasized ? styleTokens.highlight_accent : styleTokens.brand_accent;
          const pop = spring({
            frame: Math.max(0, frame - Math.round((cue.start_ms / 1000) * fps)),
            fps,
            config: { damping: 14, stiffness: 260, mass: 0.6 },
          });
          const scale =
            captions.style === "kinetic_pop" && isActive
              ? interpolate(pop, [0, 1], [0.86, 1.12])
              : 1;
          return (
            <span
              key={`${cue.start_ms}-${idx}`}
              style={{
                display: "inline-block",
                fontSize,
                // Same box in every state, so the line never reflows as the highlight moves.
                padding: isBar ? "2px 9px" : "4px 14px",
                borderRadius: 6,
                backgroundColor: highlight ? fill : "transparent",
                // The ring keeps the highlight visible on scenes painted in the accent itself.
                boxShadow: highlight ? `0 0 0 6px ${surface}` : undefined,
                position: "relative",
                zIndex: highlight ? 1 : undefined,
                color: highlight
                  ? getReadableInk(fill)
                  : isEmphasized || (isActive && !isBar)
                    ? styleTokens.highlight_accent
                    : isBar && !isActive
                      ? mixHex(surface, ink, 0.72)
                      : ink,
                transform: scale === 1 ? undefined : `scale(${scale.toFixed(4)})`,
                ...(isBar || highlight ? {} : outline),
              }}
            >
              {cue.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
