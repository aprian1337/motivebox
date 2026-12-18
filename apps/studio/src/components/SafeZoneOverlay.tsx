import React from "react";

export type SafeZonePlatform = "off" | "tiktok" | "reels" | "shorts";

interface SafeZoneOverlayProps {
  platform: SafeZonePlatform;
  isHorizontal: boolean;
}

const PLATFORM_CONFIG: Record<
  Exclude<SafeZonePlatform, "off">,
  {
    label: string;
    topPct: number;
    bottomPct: number;
    rightPct: number;
  }
> = {
  tiktok: { label: "TikTok UI Safe Zone", topPct: 11, bottomPct: 24, rightPct: 15 },
  reels: { label: "Instagram Reels Safe Zone", topPct: 12, bottomPct: 22, rightPct: 14 },
  shorts: { label: "YouTube Shorts Safe Zone", topPct: 10, bottomPct: 21, rightPct: 15 },
};

/**
 * Non-destructive visual HUD guide rendered only inside the live preview frame.
 * Never rendered inside MotiveboxComposition or baked into exported MP4 files.
 */
export const SafeZoneOverlay: React.FC<SafeZoneOverlayProps> = ({ platform, isHorizontal }) => {
  if (platform === "off") return null;

  const cfg = PLATFORM_CONFIG[platform];

  if (isHorizontal) {
    return (
      <div className="mb-safe-overlay" aria-hidden="true">
        <div className="mb-safe-zone-box mb-safe-zone-h-frame">
          <span className="mb-safe-zone-tag">16:9 Title Safe (5%)</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-safe-overlay" aria-hidden="true">
      <div className="mb-safe-zone-region mb-safe-zone-top" style={{ height: `${cfg.topPct}%` }}>
        <span className="mb-safe-zone-tag">{cfg.label}</span>
      </div>
      <div
        className="mb-safe-zone-region mb-safe-zone-right"
        style={{
          top: `${cfg.topPct}%`,
          bottom: `${cfg.bottomPct}%`,
          width: `${cfg.rightPct}%`,
        }}
      >
        <span className="mb-safe-zone-mini">Icons</span>
      </div>
      <div
        className="mb-safe-zone-region mb-safe-zone-bottom"
        style={{ height: `${cfg.bottomPct}%` }}
      >
        <span className="mb-safe-zone-mini">Caption &amp; Bio Area</span>
      </div>
    </div>
  );
};
