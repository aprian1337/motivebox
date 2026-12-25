import React, { useEffect, useMemo, useRef } from "react";
import curious from "../../../../assets/cast/raka-curious.svg?raw";
import explaining from "../../../../assets/cast/raka-explaining.svg?raw";
import neutral from "../../../../assets/cast/raka-neutral.svg?raw";
import surprised from "../../../../assets/cast/raka-surprised.svg?raw";

const DRAWINGS = { neutral, curious, explaining, surprised };
export type RakaExpression = keyof typeof DRAWINGS;

/** Marks the eyes of the bundled drawing so CSS can blink them and move the pupils. */
export function withLiveEyes(svg: string): string {
  return svg
    .replace(/width="\d+" height="\d+" role="img" aria-label="[^"]*"/, 'preserveAspectRatio="xMidYMax meet" aria-hidden="true"')
    .replace(/<ellipse /g, '<ellipse class="eyeball" ')
    .replace(/<circle ([^>]*r="(?:15|4\.5)")/g, '<circle class="pupil" $1');
}

/** The starter host, drawn live: he blinks and his eyes follow the pointer. */
export const Raka: React.FC<{ expression: RakaExpression }> = ({ expression }) => {
  const root = useRef<HTMLDivElement>(null);
  const html = useMemo(() => ({ __html: withLiveEyes(DRAWINGS[expression]) }), [expression]);

  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = root.current;
        if (!el) return;
        const box = el.getBoundingClientRect();
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height * 0.32);
        const distance = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, distance / 260);
        el.style.setProperty("--look-x", `${((dx / distance) * 9 * reach).toFixed(1)}px`);
        el.style.setProperty("--look-y", `${((dy / distance) * 6 * reach).toFixed(1)}px`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div ref={root} className="raka" aria-hidden="true">
      <div key={expression} className="raka raka-in" dangerouslySetInnerHTML={html} />
    </div>
  );
};
