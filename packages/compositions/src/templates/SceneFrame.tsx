import React from "react";
import { AbsoluteFill, Img, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { SceneSpec, StyleTokens } from "@motivebox/contracts";
import { MotionCanvas } from "../MotionCanvas.js";
import { msToFrames, resolveCameraTransform } from "../motion.js";

export interface SceneFrameProps {
  scene: SceneSpec;
  styleTokens: StyleTokens;
  backgroundUrl?: string;
  children: React.ReactNode;
}

/**
 * Shared scene container handling camera motion, background artwork, LLM-authored
 * declarative vector motion_elements, editorial vignette, and clean exit transitions.
 */
export const SceneFrame: React.FC<SceneFrameProps> = ({
  scene,
  styleTokens,
  backgroundUrl,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const durationFrames = msToFrames(scene.duration_ms, fps);
  const progress = durationFrames > 1 ? frame / (durationFrames - 1) : 1;

  const transitionFrames = Math.min(10, Math.max(4, Math.floor(durationFrames * 0.15)));
  const exitStart = Math.max(0, durationFrames - transitionFrames);

  let exitOpacity = 1;
  let exitClipPath: string | undefined;

  if (frame >= exitStart && scene.transition_out !== "cut") {
    const outProgress = interpolate(frame, [exitStart, durationFrames], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    if (scene.transition_out === "crossfade") {
      exitOpacity = 1 - outProgress;
    } else if (scene.transition_out === "soft_wipe_left") {
      exitClipPath = `inset(0 ${(outProgress * 100).toFixed(2)}% 0 0)`;
    } else if (scene.transition_out === "soft_wipe_up") {
      exitClipPath = `inset(0 0 ${(outProgress * 100).toFixed(2)}% 0)`;
    }
  }

  const cameraTransform = resolveCameraTransform(scene.camera_motion, progress);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: styleTokens.surface_color,
        color: styleTokens.text_primary,
        fontFamily: styleTokens.font_body,
        opacity: exitOpacity,
        clipPath: exitClipPath,
        overflow: "hidden",
      }}
    >
      {/* Background visual layer */}
      <AbsoluteFill style={{ transform: cameraTransform }}>
        {backgroundUrl ? (
          <Img
            src={backgroundUrl}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              backgroundColor: styleTokens.surface_color,
              backgroundImage: `radial-gradient(circle at 22% 18%, ${styleTokens.brand_accent}26 0%, transparent 52%), radial-gradient(circle at 80% 78%, ${styleTokens.highlight_accent}1E 0%, transparent 48%)`,
            }}
          />
        )}
      </AbsoluteFill>

      {/* Subtle studio vignette keeping foreground typography & captions legible */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(14,16,21,0.52) 0%, rgba(14,16,21,0.14) 38%, rgba(14,16,21,0.22) 64%, rgba(14,16,21,0.82) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* LLM-authored declarative animated vector layer (scales cleanly to 9:16 and 16:9) */}
      {scene.motion_elements && scene.motion_elements.length > 0 ? (
        <AbsoluteFill style={{ transform: cameraTransform }}>
          <MotionCanvas elements={scene.motion_elements} styleTokens={styleTokens} />
        </AbsoluteFill>
      ) : null}

      {children}
    </AbsoluteFill>
  );
};
