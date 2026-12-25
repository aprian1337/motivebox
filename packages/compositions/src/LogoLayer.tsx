import React from "react";
import { Img, useVideoConfig } from "remotion";
import type { Logo } from "@motivebox/contracts";

/** The channel's own mark, in the strip above the type and clear of the buttons of every app. */
export const LogoLayer: React.FC<{ logo: Logo; url: string }> = ({ logo, url }) => {
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height) / 100;
  const upright = height > width;
  const left = logo.corner === "top_left";
  return (
    <Img
      src={url}
      style={{
        position: "absolute",
        top: unit * (upright ? 7 : 2.6),
        [left ? "left" : "right"]: unit * 6,
        width: unit * (logo.size_pct ?? 14),
        height: unit * (upright ? 10 : 6.4),
        objectFit: "contain",
        objectPosition: left ? "left top" : "right top",
        opacity: (logo.opacity_pct ?? 100) / 100,
      }}
    />
  );
};
