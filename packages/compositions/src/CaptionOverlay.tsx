import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CaptionTrack, StyleTokens } from "@motivebox/contracts";
import { getReadableInk, resolveActiveCaptionWindow } from "./motion.js";

export interface CaptionOverlayProps {
  captions: CaptionTrack;
  styleTokens: StyleTokens;
}

/**
 * Word-level animated caption overlay honoring Reels/Shorts/TikTok bottom safe zones.
 */
export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({ captions, styleTokens }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const activeWindow = resolveActiveCaptionWindow(captions.words, currentMs, 4);
  if (!activeWindow) {
    return null;
  }

  const isVertical = width <= 1200;
  const fontSize = isVertical ? 54 : 44;

  const containerStyle: React.CSSProperties = {
    position: "absolute",
    left: 64,
    right: 64,
    bottom: Math.max(80, captions.safe_bottom_px),
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    pointerEvents: "none",
    zIndex: 40,
  };

  if (captions.style === "clean_subtitle_bar") {
    return (
      <div style={containerStyle}>
        <div
          style={{
            backgroundColor: "rgba(14, 16, 21, 0.84)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            borderRadius: 18,
            padding: "16px 28px",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "10px 14px",
            maxWidth: "92%",
            fontFamily: styleTokens.font_body,
          }}
        >
          {activeWindow.words.map((cue, idx) => {
            const isActive = idx === activeWindow.activeIndex;
            return (
              <span
                key={`${cue.start_ms}-${idx}`}
                style={{
                  fontSize,
                  lineHeight: 1.25,
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? styleTokens.highlight_accent : styleTokens.text_primary,
                }}
              >
                {cue.word}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "10px 14px",
          maxWidth: "94%",
          fontFamily: styleTokens.font_display,
        }}
      >
        {activeWindow.words.map((cue, idx) => {
          const isActive = idx === activeWindow.activeIndex;
          const wordStartFrame = Math.round((cue.start_ms / 1000) * fps);
          const pop = spring({
            frame: Math.max(0, frame - wordStartFrame),
            fps,
            config: { damping: 14, stiffness: 260, mass: 0.6 },
          });
          const scale =
            captions.style === "kinetic_pop" && isActive
              ? interpolate(pop, [0, 1], [0.88, 1.08])
              : isActive
                ? 1.03
                : 1;

          const isActivePill = isActive && captions.style === "word_highlight_pill";
          const activePillInk = getReadableInk(styleTokens.brand_accent);

          return (
            <span
              key={`${cue.start_ms}-${idx}`}
              style={{
                display: "inline-block",
                fontSize,
                lineHeight: 1.18,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                padding: isActivePill ? "6px 18px" : "6px 8px",
                borderRadius: 14,
                backgroundColor: isActivePill
                  ? styleTokens.brand_accent
                  : "rgba(12, 14, 18, 0.76)",
                color:
                  isActive && captions.style === "kinetic_pop"
                    ? styleTokens.highlight_accent
                    : isActivePill
                      ? activePillInk
                      : "#FFFFFF",
                transform: `scale(${scale.toFixed(4)})`,
                textShadow:
                  isActivePill && activePillInk === "#07121C"
                    ? "none"
                    : "0 3px 16px rgba(0, 0, 0, 0.45)",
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
