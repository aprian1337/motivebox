import React from "react";

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Motivebox ribbon mark. Warm signal tones adapt through the shared brand tokens.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 26, className }) => (
  <svg
    viewBox="0 0 64 48"
    width={Math.round(size * 1.25)}
    height={size}
    fill="none"
    role="img"
    aria-label="Motivebox"
    className={className}
  >
    {/* Left ascending diagonal ribbon */}
    <path
      d="M7 40L21.5 10C22.8 7.4 26.5 7.4 27.8 10L34.5 24L27.5 38L23.2 29L17.8 40C16.9 41.8 15 43 13 43H10C7.5 43 5.9 42.2 7 40Z"
      fill="var(--mb-brand-primary)"
    />
    {/* Right ascending & descending ribbon */}
    <path
      d="M29.5 24L36.2 10C37.5 7.4 41.2 7.4 42.5 10L57 40C58.1 42.2 56.5 43 54 43H49.5C47.5 43 45.6 41.8 44.7 40L39.3 28.8L35 37.8C33.8 40.3 30.2 40.3 29 37.8L29.5 24Z"
      fill="var(--mb-brand-ocean)"
    />
  </svg>
);
