import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  Loop,
  OffthreadVideo,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { BackgroundClip, SceneSpec, StyleTokens } from "@motivebox/contracts";
import {
  mixHex,
  msToFrames,
  msToStartFrame,
  resolveCameraTransform,
  transitionFrames,
} from "../motion.js";

export interface SceneFrameProps {
  scene: SceneSpec;
  styleTokens: StyleTokens;
  background?: SceneBackground;
  children: React.ReactNode;
}

/** A picture, or a clip that plays again when the scene is longer. */
export interface SceneBackground {
  url: string;
  clip?: BackgroundClip;
}

export function resolveBackground(
  scene: SceneSpec,
  assetUrls: Record<string, string>
): SceneBackground | undefined {
  const clip = scene.background_clip;
  const clipUrl = clip ? assetUrls[clip.asset_id] : undefined;
  if (clip && clipUrl) return { url: clipUrl, clip };
  const url = scene.background_asset_id ? assetUrls[scene.background_asset_id] : undefined;
  return url ? { url } : undefined;
}

/**
 * Shared scene container: backdrop, camera and exit transition. The composition keeps a scene
 * mounted for `transitionFrames` past its end, on top of the next one, so exits reveal the
 * following scene instead of an empty frame.
 */
export const SceneFrame: React.FC<SceneFrameProps> = ({
  scene,
  styleTokens,
  background,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const duration = msToFrames(scene.duration_ms, fps);
  const exit = interpolate(
    frame,
    [duration, duration + Math.max(1, transitionFrames(scene, fps))],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    }
  );
  const pct = (exit * 100).toFixed(2);
  const clipPath =
    exit === 0
      ? undefined
      : scene.transition_out === "soft_wipe_left"
        ? `inset(0 ${pct}% 0 0)`
        : scene.transition_out === "soft_wipe_up"
          ? `inset(0 0 ${pct}% 0)`
          : undefined;
  const clip = background?.clip;
  const camera = resolveCameraTransform(scene.camera_motion, duration > 1 ? frame / duration : 1);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: styleTokens.surface_color,
        color: styleTokens.text_primary,
        fontFamily: styleTokens.font_body,
        opacity: scene.transition_out === "crossfade" ? 1 - exit : 1,
        clipPath,
        overflow: "hidden",
        // Holds white type on a bright sky without darkening the whole picture.
        textShadow: clip?.filmed ? `0 2px 28px ${styleTokens.surface_color}A6` : undefined,
      }}
    >
      <AbsoluteFill style={{ transform: camera }}>
        {background && clip ? (
          <Loop durationInFrames={msToFrames(clip.duration_ms - (clip.start_ms ?? 0), fps)}>
            <OffthreadVideo
              src={background.url}
              trimBefore={msToStartFrame(clip.start_ms ?? 0, fps)}
              muted
              pauseWhenBuffering
              style={COVER}
            />
          </Loop>
        ) : background ? (
          <Img src={background.url} style={COVER} />
        ) : (
          <Backdrop styleTokens={styleTokens} seed={scene.scene_id} />
        )}
      </AbsoluteFill>
      {background ? (
        // Photos and paintings need help holding type; flat backdrops do not. Footage is there to be
        // seen, so its shade is lighter.
        <AbsoluteFill
          style={{
            background: clip?.filmed
              ? shade(styleTokens.surface_color, "8C", "40")
              : shade(styleTokens.surface_color, "D9", "40"),
          }}
        />
      ) : null}
      {children}
    </AbsoluteFill>
  );
};

const shade = (color: string, edge: string, middle: string) =>
  `linear-gradient(180deg, ${color}${edge} 0%, ${color}${middle} 40%, ${color}${middle} 60%, ${color}${edge} 100%)`;

const COVER: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover" };

/** Flat, low-contrast backdrop. Each visual style has its own construction. */
const Backdrop: React.FC<{ styleTokens: StyleTokens; seed: string }> = ({ styleTokens, seed }) => {
  const { width, height } = useVideoConfig();
  const { surface_color: surface, text_primary: ink, brand_accent: accent } = styleTokens;
  // Scenes alternate sides so the backdrop does not sit still for the whole episode.
  const flip = [...seed].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 2 === 1;
  const mirror = flip ? `translate(${width} 0) scale(-1 1)` : undefined;
  const unit = Math.min(width, height);

  let shapes: React.ReactNode;
  switch (styleTokens.preset) {
    case "clean_motion_graphics": {
      const step = unit / 9;
      const line = mixHex(surface, ink, 0.07);
      shapes = (
        <g stroke={line} strokeWidth={2}>
          {Array.from({ length: Math.ceil(width / step) }, (_, i) => (
            <line key={`v${i}`} x1={i * step} x2={i * step} y1={0} y2={height} />
          ))}
          {Array.from({ length: Math.ceil(height / step) }, (_, i) => (
            <line key={`h${i}`} x1={0} x2={width} y1={i * step} y2={i * step} />
          ))}
        </g>
      );
      break;
    }
    case "paper_cutout":
      shapes = (
        <g transform={mirror}>
          <path
            d={`M0 ${height * 0.7} L${width * 0.42} ${height * 0.64} L${width} ${height * 0.75} V${height} H0Z`}
            fill={mixHex(surface, ink, 0.07)}
          />
          <path
            d={`M0 ${height * 0.83} L${width * 0.58} ${height * 0.79} L${width} ${height * 0.86} V${height} H0Z`}
            fill={mixHex(surface, accent, 0.2)}
          />
        </g>
      );
      break;
    case "cinematic_illustration":
      shapes = (
        <g transform={mirror}>
          <rect
            y={height * 0.58}
            width={width}
            height={height * 0.42}
            fill={mixHex(surface, accent, 0.07)}
          />
          <circle
            cx={width * 0.74}
            cy={height * 0.58}
            r={unit * 0.34}
            fill={mixHex(surface, accent, 0.13)}
          />
          <rect
            y={height * 0.58}
            width={width}
            height={height * 0.42}
            fill={mixHex(surface, "#000000", 0.3)}
          />
        </g>
      );
      break;
    default:
      shapes = (
        <g transform={mirror}>
          <path
            d={`M${width} ${height * 0.3} A${unit * 0.72} ${unit * 0.72} 0 0 0 ${width} ${height * 0.3 + unit * 1.44}Z`}
            fill={mixHex(surface, ink, 0.045)}
          />
        </g>
      );
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={surface} />
      {shapes}
    </svg>
  );
};
