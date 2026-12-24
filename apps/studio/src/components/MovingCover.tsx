import React, { useEffect, useState } from "react";
import type { SceneDocumentV1 } from "@motivebox/contracts";
import { SceneStill } from "./SceneStill.js";

const RESTING_MS = 2000;

/** The opening scene of an episode. It plays while the pointer is on it. */
export const MovingCover: React.FC<{
  document: SceneDocumentV1;
  assetUrls: Record<string, string>;
  playing: boolean;
}> = ({ document, assetUrls, playing }) => {
  const [ms, setMs] = useState(RESTING_MS);
  const length = document.scenes[0].duration_ms;

  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = requestAnimationFrame(function tick(now) {
      setMs((now - start) % length);
      frame = requestAnimationFrame(tick);
    });
    const start = performance.now();
    return () => {
      cancelAnimationFrame(frame);
      setMs(RESTING_MS);
    };
  }, [length, playing]);

  return (
    <div className="w-full">
      <SceneStill
        document={document}
        assetUrls={assetUrls}
        atMs={Math.max(0, Math.min(ms, length - 1))}
      />
    </div>
  );
};
