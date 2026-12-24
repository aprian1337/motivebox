import React from "react";
import { useVideoConfig } from "remotion";

/** The Motivebox mark and name in the top corner of a trial export, readable on any footage. */
export const Watermark: React.FC = () => {
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height) / 100;

  return (
    <div
      style={{
        position: "absolute",
        // Clear of the buttons that TikTok and Reels put on the right and at the bottom.
        top: unit * 7,
        left: unit * 6,
        display: "flex",
        alignItems: "center",
        gap: unit * 1.4,
        padding: `${unit * 1.4}px ${unit * 2.2}px`,
        borderRadius: unit * 1.4,
        backgroundColor: "rgba(12, 14, 18, 0.62)",
        color: "#FFFFFF",
        fontFamily: "'Instrument Sans Variable', 'Instrument Sans', sans-serif",
        fontSize: unit * 3.4,
        fontWeight: 600,
        lineHeight: 1,
      }}
    >
      <svg viewBox="8 12 90.42 78" height={unit * 3.2} fill="none" aria-hidden="true">
        <g stroke="currentColor" strokeWidth={19}>
          <path d="M17.5 90V37.5A16 16 0 0 1 49.5 37.5V90" />
          <path d="M49.5 90V37.5A16 16 0 0 1 81.5 37.5V55.16" />
        </g>
        <rect
          x="-13"
          y="-13"
          width="26"
          height="26"
          rx="4"
          fill="#2F6FFF"
          transform="translate(83 74.58) rotate(12)"
        />
      </svg>
      Made with motivebox
    </div>
  );
};
