import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import type { StyleTokens } from "@motivebox/contracts";

const TILE = 256;
const tiles = new Map<string, string>();

/** A tile of light and dark specks, always the same ones, made once. */
function tile(name: string, stretch: number, strength: number): string {
  const known = tiles.get(name);
  if (known) return known;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [TILE, TILE];
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const image = ctx.createImageData(TILE, TILE);
  let state = 7;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0, left = 0, value = 0; x < TILE; x++, left--) {
      if (left <= 0) {
        value = next() * 2 - 1;
        left = 1 + Math.floor(next() * stretch);
      }
      const i = (y * TILE + x) * 4;
      image.data.fill(value > 0 ? 255 : 0, i, i + 3);
      image.data[i + 3] = Math.abs(value) ** 1.5 * 255 * strength;
    }
  }
  ctx.putImageData(image, 0, 0);
  const url = `url(${canvas.toDataURL("image/png")})`;
  tiles.set(name, url);
  return url;
}

const VIGNETTE =
  "radial-gradient(ellipse at 50% 46%, transparent 52%, rgba(0,0,0,0.2) 82%, rgba(0,0,0,0.46) 108%)";

/** What lies over the whole picture and under the captions, as on film or on paper. */
export const TextureLayer: React.FC<{ styleTokens: StyleTokens }> = ({ styleTokens }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  // Film changes its grain with every picture, twelve times a second is enough to see it.
  const turn = Math.floor(frame / 2.5);
  const jump = `${(turn * 97) % TILE}px ${(turn * 151) % TILE}px`;
  const grain = {
    backgroundImage: tile("grain", 1, 0.2),
    backgroundPosition: jump,
    backgroundSize: TILE * 1.5,
  };
  switch (styleTokens.texture ?? "none") {
    case "none":
      return null;
    case "grain":
      return <AbsoluteFill style={grain} />;
    case "vignette":
      return <AbsoluteFill style={{ background: VIGNETTE }} />;
    case "paper":
      return (
        <AbsoluteFill
          style={{ backgroundImage: tile("paper", 7, 0.13), backgroundSize: TILE * 2.5 }}
        />
      );
    case "halftone":
      return (
        <AbsoluteFill
          style={{
            backgroundImage: `radial-gradient(circle, ${styleTokens.text_primary}2E 24%, transparent 27%)`,
            backgroundSize: `${unit / 90}px ${unit / 90}px`,
          }}
        />
      );
    case "scanlines":
      return (
        <AbsoluteFill
          style={{
            backgroundImage: `${VIGNETTE}, repeating-linear-gradient(0deg, rgba(0,0,0,0.2) 0 ${unit / 360}px, transparent ${unit / 360}px ${unit / 120}px)`,
          }}
        />
      );
    case "dust":
      return (
        <>
          <AbsoluteFill style={grain} />
          <AbsoluteFill>
            <svg width={width} height={height} fill="none" stroke="#FFFFFF" opacity={0.5}>
              {[0, 1, 2, 3].map((i) => {
                const at = (salt: number) =>
                  ((Math.sin(turn * 12.9 + i * 78.2 + salt) + 1) * 499) % 1;
                const [x, y] = [at(1) * width, at(2) * height];
                const size = unit * (0.004 + 0.022 * at(3) ** 3);
                return at(4) < 0.45 ? (
                  <path
                    key={i}
                    d={`M${x} ${y} q${size} ${-size} ${size * 2} ${size * at(5)}`}
                    strokeWidth={unit * 0.0016}
                  />
                ) : null;
              })}
            </svg>
          </AbsoluteFill>
        </>
      );
  }
};
