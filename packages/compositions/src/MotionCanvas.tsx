import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { MotionElement, StyleTokens } from "@motivebox/contracts";

export interface MotionCanvasProps {
  elements: MotionElement[];
  styleTokens: StyleTokens;
}

/**
 * Resolves semantic Project Identity color tokens or validated hex strings
 * so LLM-authored vector illustrations automatically match dark/light themes.
 */
export function resolveMotionColor(
  color: string | null | undefined,
  styleTokens: StyleTokens,
  fallback: string
): string {
  if (!color) return fallback;
  switch (color) {
    case "brand_accent":
      return styleTokens.brand_accent;
    case "highlight_accent":
      return styleTokens.highlight_accent;
    case "text_primary":
      return styleTokens.text_primary;
    case "surface_color":
      return styleTokens.surface_color;
    case "muted":
      return `${styleTokens.text_primary}55`;
    case "none":
      return "none";
    default:
      return /^#[0-9A-Fa-f]{6}$/.test(color) ? color : fallback;
  }
}

/**
 * Deterministic Remotion SVG vector animation layer driven 100% by `useCurrentFrame()`,
 * `spring()`, and `interpolate()` (zero CSS animations/transitions per Remotion best practices).
 */
export const MotionCanvas: React.FC<MotionCanvasProps> = ({ elements, styleTokens }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (!elements || elements.length === 0) {
    return null;
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid meet"
        width="100%"
        height="100%"
        style={{ overflow: "visible" }}
      >
        {elements.map((el) => {
          const delayFrames = Math.round(((el.delay_ms ?? 0) / 1000) * fps);
          const durationFrames = Math.max(
            4,
            Math.round(((el.duration_ms ?? 600) / 1000) * fps)
          );
          const localFrame = frame - delayFrames;
          const clampedFrame = Math.max(0, localFrame);

          const linearProgress = interpolate(clampedFrame, [0, durationFrames], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });

          const springProgress = spring({
            frame: clampedFrame,
            fps,
            config: { damping: 14, stiffness: 170, mass: 0.75 },
          });

          const baseOpacity = Math.min(1, Math.max(0, (el.opacity_pct ?? 100) / 100));
          const enterKind = el.enter ?? "fade";
          const loopKind = el.loop_motion ?? "none";

          // Enter transform & opacity
          let opacity = localFrame < 0 ? 0 : baseOpacity;
          let tx = 0;
          let ty = 0;
          let scale = 1;
          let drawProgress = 1;

          if (localFrame >= 0) {
            switch (enterKind) {
              case "fade":
                opacity = baseOpacity * linearProgress;
                break;
              case "pop":
                opacity = baseOpacity * Math.min(1, linearProgress * 2.2);
                scale = interpolate(springProgress, [0, 1], [0.55, 1]);
                break;
              case "scale_in":
                opacity = baseOpacity * linearProgress;
                scale = interpolate(linearProgress, [0, 1], [0.75, 1]);
                break;
              case "slide_up":
                opacity = baseOpacity * linearProgress;
                ty = interpolate(springProgress, [0, 1], [44, 0]);
                break;
              case "slide_left":
                opacity = baseOpacity * linearProgress;
                tx = interpolate(springProgress, [0, 1], [52, 0]);
                break;
              case "draw_stroke":
                opacity = baseOpacity * Math.min(1, linearProgress * 3);
                drawProgress = linearProgress;
                break;
            }
          }

          // Deterministic frame-driven continuous loop motion
          const tSec = clampedFrame / fps;
          let rotationDeg = 0;
          if (localFrame >= 0) {
            switch (loopKind) {
              case "float":
                ty += Math.sin(tSec * Math.PI * 1.4) * 10;
                break;
              case "pulse":
                opacity *= 0.82 + 0.18 * Math.sin(tSec * Math.PI * 2.2);
                break;
              case "breathe":
                scale *= 1 + 0.045 * Math.sin(tSec * Math.PI * 1.5);
                break;
              case "spin":
                rotationDeg = (tSec * 45) % 360;
                break;
              case "none":
              default:
                break;
            }
          }

          const fill = resolveMotionColor(
            el.fill,
            styleTokens,
            el.kind === "line" || el.kind === "path" || el.kind === "progress_ring"
              ? "none"
              : styleTokens.brand_accent
          );
          const stroke = resolveMotionColor(
            el.stroke,
            styleTokens,
            el.kind === "line" || el.kind === "path" || el.kind === "progress_ring"
              ? styleTokens.brand_accent
              : "none"
          );
          const strokeWidth = el.stroke_width ?? 4;

          // Center pivot for scale/spin around each element's visual center
          const cx =
            el.kind === "rect"
              ? (el.x ?? 0) + (el.width ?? 120) / 2
              : el.kind === "line"
                ? ((el.x ?? 0) + (el.x2 ?? (el.x ?? 0) + 120)) / 2
                : el.x ?? 500;
          const cy =
            el.kind === "rect"
              ? (el.y ?? 0) + (el.height ?? 120) / 2
              : el.kind === "line"
                ? ((el.y ?? 0) + (el.y2 ?? (el.y ?? 0))) / 2
                : el.y ?? 500;

          const transform = `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${rotationDeg.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${(-cx).toFixed(2)} ${(-cy).toFixed(2)})`;

          const drawProps =
            enterKind === "draw_stroke"
              ? {
                  pathLength: 1,
                  strokeDasharray: "1",
                  strokeDashoffset: (1 - drawProgress).toFixed(4),
                }
              : {};

          return (
            <g key={el.id} opacity={Number(opacity.toFixed(4))} transform={transform}>
              {el.kind === "rect" ? (
                <rect
                  x={el.x ?? 0}
                  y={el.y ?? 0}
                  width={el.width ?? 140}
                  height={el.height ?? 140}
                  rx={el.radius ?? 16}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  {...drawProps}
                />
              ) : el.kind === "circle" ? (
                <circle
                  cx={el.x ?? 500}
                  cy={el.y ?? 500}
                  r={el.radius ?? 60}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  {...drawProps}
                />
              ) : el.kind === "ellipse" ? (
                <ellipse
                  cx={el.x ?? 500}
                  cy={el.y ?? 500}
                  rx={(el.width ?? 160) / 2}
                  ry={(el.height ?? 90) / 2}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  {...drawProps}
                />
              ) : el.kind === "line" ? (
                <line
                  x1={el.x ?? 200}
                  y1={el.y ?? 500}
                  x2={el.x2 ?? 800}
                  y2={el.y2 ?? 500}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  {...drawProps}
                />
              ) : el.kind === "path" && el.path_d ? (
                <path
                  d={el.path_d}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  {...drawProps}
                />
              ) : el.kind === "text" && el.text ? (
                <text
                  x={el.x ?? 500}
                  y={el.y ?? 500}
                  fill={fill}
                  fontFamily={styleTokens.font_display}
                  fontSize={el.font_size ?? 34}
                  fontWeight={700}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {el.text}
                </text>
              ) : el.kind === "progress_ring" ? (
                (() => {
                  const r = el.radius ?? 90;
                  const targetPct = Math.min(100, Math.max(0, el.progress_pct ?? 75)) / 100;
                  const currentPct = targetPct * (enterKind === "draw_stroke" ? drawProgress : linearProgress);
                  return (
                    <>
                      <circle
                        cx={el.x ?? 500}
                        cy={el.y ?? 500}
                        r={r}
                        fill="none"
                        stroke={`${styleTokens.text_primary}24`}
                        strokeWidth={strokeWidth}
                      />
                      <circle
                        cx={el.x ?? 500}
                        cy={el.y ?? 500}
                        r={r}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                        strokeLinecap="round"
                        pathLength={1}
                        strokeDasharray="1"
                        strokeDashoffset={(1 - currentPct).toFixed(4)}
                        transform={`rotate(-90 ${el.x ?? 500} ${el.y ?? 500})`}
                      />
                    </>
                  );
                })()
              ) : null}
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
