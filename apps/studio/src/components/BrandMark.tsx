import React from "react";

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Motivebox interlocking bracket symbol.
 * Works cleanly at 16px favicon scale and in monochrome.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 22, className }) => (
  <svg
    viewBox="0 0 64 64"
    width={size}
    height={size}
    fill="none"
    role="img"
    aria-label="Motivebox"
    className={className}
  >
    <path
      d="M18 8H42C44.2091 8 46 9.79086 46 12C46 14.2091 44.2091 16 42 16H20C17.7909 16 16 17.7909 16 20V42C16 44.2091 14.2091 46 12 46C9.79086 46 8 44.2091 8 42V18C8 12.4772 12.4772 8 18 8Z"
      fill="var(--mb-ink-primary)"
    />
    <path
      d="M56 22V46C56 51.5228 51.5228 56 46 56H22C19.7909 56 18 54.2091 18 52C18 49.7909 19.7909 48 22 48H44C46.2091 48 48 46.2091 48 44V22C48 19.7909 49.7909 18 52 18C54.2091 18 56 19.7909 56 22Z"
      fill="var(--mb-brand-primary)"
    />
    <rect x="24" y="24" width="16" height="16" rx="4.5" fill="var(--mb-brand-primary)" />
  </svg>
);
