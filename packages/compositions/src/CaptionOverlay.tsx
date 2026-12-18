import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CaptionTrack, SceneSpec, StyleTokens } from "@motivebox/contracts";
import {
  getReadableInk,
  isCaptionsHiddenAtMs,
  resolveActiveCaptionWindow,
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
  styleTokens,
  scenes,
}) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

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
  const baseFontSize = isVertical ? 54 : 44;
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

  if (captions.style === "clean_subtitle_bar") {
    return (
      <div style={containerStyle}>
        <div
          style={{
            backgroundColor: "rgba(12, 14, 18, 0.84)",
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
            const isEmphasized = Boolean(cue.emphasis);
            return (
              <span
                key={`${cue.start_ms}-${idx}`}
                style={{
                  fontSize: isEmphasized ? Math.round(fontSize * 1.06) : fontSize,
                  lineHeight: 1.25,
                  fontWeight: isActive || isEmphasized ? 800 : 500,
                  color:
                    isActive || isEmphasized
                      ? styleTokens.highlight_accent
                      : styleTokens.text_primary,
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
          const isEmphasized = Boolean(cue.emphasis);
          const wordStartFrame = Math.round((cue.start_ms / 1000) * fps);
          const pop = spring({
            frame: Math.max(0, frame - wordStartFrame),
            fps,
            config: { damping: 14, stiffness: 260, mass: 0.6 },
          });
          const scale =
            captions.style === "kinetic_pop" && isActive
              ? interpolate(pop, [0, 1], [0.88, isEmphasized ? 1.14 : 1.08])
              : isActive
                ? isEmphasized
                  ? 1.08
                  : 1.03
                : isEmphasized
                  ? 1.04
                  : 1;

          const isActivePill = isActive && captions.style === "word_highlight_pill";
          const pillFill = isEmphasized ? styleTokens.highlight_accent : styleTokens.brand_accent;
          const activePillInk = getReadableInk(pillFill);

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
                backgroundColor: isActivePill ? pillFill : "rgba(12, 14, 18, 0.76)",
                color: isActivePill
                  ? activePillInk
                  : isEmphasized || (isActive && captions.style === "kinetic_pop")
                    ? styleTokens.highlight_accent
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
