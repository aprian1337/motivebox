import React from "react";
import { useVideoConfig } from "remotion";
import type { StyleTokens } from "@motivebox/contracts";
import { mixHex } from "../motion.js";

type Kind = NonNullable<StyleTokens["backdrop"]>;

const USUAL: Record<StyleTokens["preset"], Kind> = {
  editorial_2d: "arc",
  clean_motion_graphics: "grid",
  paper_cutout: "hills",
  cinematic_illustration: "horizon",
};

export const backdropOf = (style: StyleTokens): Kind => style.backdrop ?? USUAL[style.preset];

/** Always the same number for the same `i`, from 0 to 1. */
const spread = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const count = (n: number) => Array.from({ length: Math.max(0, Math.ceil(n)) }, (_, i) => i);

/** Flat, low-contrast backdrop. Each look has its own construction. */
export const Backdrop: React.FC<{ styleTokens: StyleTokens; seed: string }> = (props) => {
  const { width, height } = useVideoConfig();
  return <BackdropPicture {...props} width={width} height={height} />;
};

/** The backdrop at a size of one's own, also outside a video. */
export const BackdropPicture: React.FC<{
  styleTokens: StyleTokens;
  seed: string;
  width: number;
  height: number;
}> = ({ styleTokens, seed, width, height }) => {
  const { surface_color, text_primary: ink, brand_accent: accent } = styleTokens;
  // Scenes alternate sides so the backdrop does not sit still for the whole episode.
  const flip = [...seed].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 2 === 1;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={surface_color} />
      <g transform={flip ? `translate(${width} 0) scale(-1 1)` : undefined}>
        {draw(backdropOf(styleTokens), {
          w: width,
          h: height,
          unit: Math.min(width, height),
          toInk: (amount) => mixHex(surface_color, ink, amount),
          toAccent: (amount) => mixHex(surface_color, accent, amount),
          toBlack: (amount) => mixHex(surface_color, "#000000", amount),
        })}
      </g>
    </svg>
  );
};

interface Room {
  w: number;
  h: number;
  /** The short side. */
  unit: number;
  toInk: (amount: number) => string;
  toAccent: (amount: number) => string;
  toBlack: (amount: number) => string;
}

function draw(kind: Kind, { w, h, unit, toInk, toAccent, toBlack }: Room): React.ReactNode {
  switch (kind) {
    case "plain":
      return null;
    case "arc":
      return (
        <path
          d={`M${w} ${h * 0.3} A${unit * 0.72} ${unit * 0.72} 0 0 0 ${w} ${h * 0.3 + unit * 1.44}Z`}
          fill={toInk(0.045)}
        />
      );
    case "grid": {
      const step = unit / 9;
      return (
        <g stroke={toInk(0.07)} strokeWidth={2}>
          {count(w / step).map((i) => (
            <line key={`v${i}`} x1={i * step} x2={i * step} y1={0} y2={h} />
          ))}
          {count(h / step).map((i) => (
            <line key={`h${i}`} x1={0} x2={w} y1={i * step} y2={i * step} />
          ))}
        </g>
      );
    }
    case "dots": {
      const step = unit / 16;
      return (
        <g fill={toInk(0.12)}>
          {count(h / step).flatMap((row) =>
            count(w / step).map((column) => (
              <circle
                key={`${row}-${column}`}
                cx={(column + (row % 2 ? 0.75 : 0.25)) * step}
                cy={(row + 0.5) * step}
                r={step * (0.06 + 0.16 * (row / (h / step)))}
              />
            ))
          )}
        </g>
      );
    }
    case "hills":
      return (
        <>
          <path
            d={`M0 ${h * 0.7} L${w * 0.42} ${h * 0.64} L${w} ${h * 0.75} V${h} H0Z`}
            fill={toInk(0.07)}
          />
          <path
            d={`M0 ${h * 0.83} L${w * 0.58} ${h * 0.79} L${w} ${h * 0.86} V${h} H0Z`}
            fill={toAccent(0.2)}
          />
        </>
      );
    case "horizon":
      return (
        <>
          <rect y={h * 0.58} width={w} height={h * 0.42} fill={toAccent(0.07)} />
          <circle cx={w * 0.74} cy={h * 0.58} r={unit * 0.34} fill={toAccent(0.13)} />
          <rect y={h * 0.58} width={w} height={h * 0.42} fill={toBlack(0.3)} />
        </>
      );
    case "rays": {
      const reach = Math.hypot(w, h);
      const [x, y] = [w * 0.5, h * 1.02];
      return (
        <g fill={toAccent(0.13)}>
          {count(14).map((i) => {
            const [a, b] = [i, i + 0.5].map((n) => Math.PI + (n / 14) * Math.PI);
            const point = (angle: number) =>
              `${x + Math.cos(angle) * reach} ${y + Math.sin(angle) * reach}`;
            return <path key={i} d={`M${x} ${y} L${point(a)} L${point(b)}Z`} />;
          })}
        </g>
      );
    }
    case "waves":
      return count(6).map((i) => {
        const y = h * (0.56 + i * 0.08);
        const size = unit * 0.045;
        const shift = -w * 0.25 * spread(i, 3);
        const crests = count(8).map((n) => `q${w / 10} ${n % 2 ? size : -size} ${w / 5} 0`);
        return (
          <path
            key={i}
            d={`M${shift} ${y} ${crests.join(" ")} V${h} H${shift}Z`}
            fill={toAccent(0.05 + i * 0.035)}
          />
        );
      });
    case "blobs":
      return count(4).map((i) => (
        <ellipse
          key={i}
          cx={w * [0.08, 0.95, 0.2, 0.86][i]}
          cy={h * [0.12, 0.34, 0.78, 0.94][i]}
          rx={unit * [0.42, 0.34, 0.3, 0.46][i]}
          ry={unit * [0.32, 0.4, 0.36, 0.3][i]}
          transform={`rotate(${i * 40} ${w * 0.5} ${h * 0.5})`}
          fill={i % 2 ? toAccent(0.14) : toInk(0.06)}
        />
      ));
    case "stripes": {
      const step = unit / 7;
      return (
        <g stroke={toInk(0.05)} strokeWidth={step / 2}>
          {count((w + h) / step).map((i) => (
            <line key={i} x1={i * step} y1={0} x2={i * step - h} y2={h} />
          ))}
        </g>
      );
    }
    case "stars":
      return count(130).map((i) => (
        <circle
          key={i}
          cx={w * spread(i, 1)}
          cy={h * spread(i, 2)}
          r={unit * (0.0008 + 0.0026 * spread(i, 4) ** 4)}
          fill={toInk(0.25 + 0.6 * spread(i, 5))}
        />
      ));
    case "rings":
      return (
        <g fill="none" stroke={toAccent(0.2)} strokeWidth={unit * 0.004}>
          {count(9).map((i) => (
            <circle key={i} cx={w * 0.82} cy={h * 0.72} r={unit * (0.12 + i * 0.13)} />
          ))}
        </g>
      );
    case "checks": {
      const step = unit / 6;
      return (
        <g fill={toInk(0.045)}>
          {count(h / step).flatMap((row) =>
            count(w / step)
              .filter((column) => (row + column) % 2 === 0)
              .map((column) => (
                <rect
                  key={`${row}-${column}`}
                  x={column * step}
                  y={row * step}
                  width={step}
                  height={step}
                />
              ))
          )}
        </g>
      );
    }
    case "beams":
      return count(4).map((i) => {
        const x = w * (0.1 + i * 0.27);
        const wide = w * (0.05 + 0.07 * spread(i, 9));
        return (
          <path
            key={i}
            d={`M${x} 0 h${wide} l${-w * 0.35 + wide} ${h} h${-wide * 3}Z`}
            fill={toAccent(0.06 + 0.05 * (i % 2))}
          />
        );
      });
  }
}
