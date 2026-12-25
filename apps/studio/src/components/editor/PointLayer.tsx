import React, { useEffect, useMemo, useRef, useState } from "react";
import { paintedShapes } from "@motivebox/compositions";

type Shapes = NonNullable<ReturnType<typeof paintedShapes>>;
type Thing = Shapes["named"][number];

/** What the drawing of a scene shows right now, as far as it is on the page. */
export function shapesOn(stage: Element | null, sceneId: string): Shapes | undefined {
  const canvas = stage?.querySelector<HTMLCanvasElement>(
    `canvas[data-custom-scene="${CSS.escape(sceneId)}"]`
  );
  return canvas ? paintedShapes(canvas) : undefined;
}

const MOST_THINGS = 10;

/** The names of the parts somebody can see now, for those who do not point with a mouse. */
export function useThings(
  stage: React.RefObject<HTMLElement | null>,
  sceneId: string | null
): string[] {
  const [names, setNames] = useState("");
  useEffect(() => {
    setNames("");
    if (!sceneId) return;
    const look = () => {
      const named = shapesOn(stage.current, sceneId)?.named;
      // The front ones first.
      if (named) {
        const front = [...new Set(named.map((one) => one.name).reverse())].slice(0, MOST_THINGS);
        setNames(front.join("\n"));
      }
    };
    look();
    const timer = window.setInterval(look, 600);
    return () => window.clearInterval(timer);
  }, [stage, sceneId]);
  return useMemo(() => names.split("\n").filter(Boolean), [names]);
}

/** Lets somebody click a part of a drawing. A click beside every part plays or pauses. */
export const PointLayer: React.FC<{
  sceneId: string;
  width: number;
  height: number;
  pointed: string | null;
  onPoint: (thing: Thing) => void;
  onMiss: () => void;
}> = ({ sceneId, width, height, pointed, onPoint, onMiss }) => {
  const layer = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<Thing | null>(null);

  const thingAt = (e: React.PointerEvent | React.MouseEvent): Thing | null => {
    const box = layer.current?.getBoundingClientRect();
    if (!box) return null;
    const x = ((e.clientX - box.left) / box.width) * width;
    const y = ((e.clientY - box.top) / box.height) * height;
    const hits = (shapesOn(layer.current?.parentElement ?? null, sceneId)?.named ?? []).filter(
      (one) => x >= one.left && x <= one.right && y >= one.top && y <= one.bottom
    );
    // The smallest one is what somebody aims at. A sky is under everything.
    const area = (t: Thing) => (t.right - t.left) * (t.bottom - t.top);
    return hits.sort((a, b) => area(a) - area(b))[0] ?? null;
  };

  const shown =
    over ??
    (pointed
      ? shapesOn(layer.current?.parentElement ?? null, sceneId)?.named.find(
          (one) => one.name === pointed
        )
      : null);
  const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));
  const at = (value: number, max: number) => `${(clamp(value, max) / max) * 100}%`;
  return (
    <div
      ref={layer}
      className="mb-point"
      data-hit={Boolean(over)}
      onPointerMove={(e) => setOver(thingAt(e))}
      onPointerLeave={() => setOver(null)}
      onClick={(e) => {
        const thing = thingAt(e);
        if (thing) onPoint(thing);
        else onMiss();
      }}
    >
      {shown ? (
        <span
          style={{
            left: at(shown.left, width),
            top: at(shown.top, height),
            right: at(width - shown.right, width),
            bottom: at(height - shown.bottom, height),
          }}
        >
          <b data-below={shown.top < height * 0.08} data-end={shown.left > width * 0.6}>
            {shown.name}
          </b>
        </span>
      ) : null}
    </div>
  );
};
