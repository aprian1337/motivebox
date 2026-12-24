import React, { useId } from "react";

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * MOTIVEBOX geometric ribbon M mark in Cyan -> Ocean Blue.
 * Renders crisply from 16px favicon up to large hero/header lockups.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 26, className }) => {
  // Ids must be unique per instance: a gradient inside a hidden copy does not paint others.
  const id = useId();
  return (
  <svg
    viewBox="0 0 64 48"
    width={Math.round(size * 1.25)}
    height={size}
    fill="none"
    role="img"
    aria-label="Motivebox"
    className={className}
  >
    <defs>
      <linearGradient id={`${id}-left`} x1="6" y1="42" x2="34" y2="6" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0284C7" />
        <stop offset="100%" stopColor="#22D3EE" />
      </linearGradient>
      <linearGradient id={`${id}-right`} x1="28" y1="6" x2="58" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#0369A1" />
      </linearGradient>
    </defs>
    {/* Left ascending diagonal ribbon */}
    <path
      d="M7 40L21.5 10C22.8 7.4 26.5 7.4 27.8 10L34.5 24L27.5 38L23.2 29L17.8 40C16.9 41.8 15 43 13 43H10C7.5 43 5.9 42.2 7 40Z"
      fill={`url(#${id}-left)`}
    />
    {/* Right ascending & descending ribbon */}
    <path
      d="M29.5 24L36.2 10C37.5 7.4 41.2 7.4 42.5 10L57 40C58.1 42.2 56.5 43 54 43H49.5C47.5 43 45.6 41.8 44.7 40L39.3 28.8L35 37.8C33.8 40.3 30.2 40.3 29 37.8L29.5 24Z"
      fill={`url(#${id}-right)`}
    />
  </svg>
);
};
