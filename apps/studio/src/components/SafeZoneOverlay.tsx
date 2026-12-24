import React from "react";

export type SafeZonePlatform = "off" | "tiktok" | "reels" | "shorts";

/** Share of the frame that each app covers with its own buttons and text. */
const COVERED: Record<Exclude<SafeZonePlatform, "off">, { top: number; bottom: number; right: number }> =
  {
    tiktok: { top: 11, bottom: 24, right: 15 },
    reels: { top: 12, bottom: 22, right: 14 },
    shorts: { top: 10, bottom: 21, right: 15 },
  };

/** Shows what an app covers, over the preview only. Exports never contain it. */
export const SafeZoneOverlay: React.FC<{ platform: SafeZonePlatform; isHorizontal: boolean }> = ({
  platform,
  isHorizontal,
}) => {
  if (platform === "off" || isHorizontal) return null;
  const { top, bottom, right } = COVERED[platform];
  return (
    <div aria-hidden="true">
      <div className="mb-safe" style={{ top: 0, left: 0, right: 0, height: `${top}%` }}>
        Tabs
      </div>
      <div
        className="mb-safe"
        style={{ top: `${top}%`, right: 0, bottom: `${bottom}%`, width: `${right}%` }}
      >
        Icons
      </div>
      <div className="mb-safe" style={{ bottom: 0, left: 0, right: 0, height: `${bottom}%` }}>
        Name and description
      </div>
    </div>
  );
};
