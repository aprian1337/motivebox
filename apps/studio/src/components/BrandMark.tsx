import React, { useState } from "react";
import "../styles/mark.css";

interface BrandMarkProps {
  /** Height in pixels. */
  size?: number;
  className?: string;
  /** "hover" hops once on load and again when pointed at. "loop" keeps hopping, for waiting. */
  motion?: "none" | "hover" | "loop";
}

/** The Motivebox mark: an m drawn by a box that hops twice. */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 24, className = "", motion = "none" }) => {
  const [hopping, setHopping] = useState(motion === "hover");
  const hop = motion === "loop" ? "loop" : hopping ? "once" : undefined;

  return (
    <svg
      viewBox="8 12 90.42 78"
      width={Math.round((size * 90.42) / 78)}
      height={size}
      fill="none"
      role="img"
      aria-label="Motivebox"
      className={`mb-mark ${className}`}
      data-hop={hop}
      onPointerEnter={motion === "hover" ? () => setHopping(true) : undefined}
      onAnimationEnd={(event) => {
        if (event.animationName === "mb-mark-box") setHopping(false);
      }}
    >
      <path className="mb-mark-trail" d="M17.5 90V37.5A16 16 0 0 1 49.5 37.5V90" />
      <path className="mb-mark-trail" d="M49.5 90V37.5A16 16 0 0 1 81.5 37.5V55.16" />
      <rect className="mb-mark-box" x="-13" y="-13" width="26" height="26" rx="4" />
    </svg>
  );
};
