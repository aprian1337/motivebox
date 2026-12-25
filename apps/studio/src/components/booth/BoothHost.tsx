import React, { useEffect, useMemo, useRef } from "react";
import neutral from "../../../../../assets/cast/raka-neutral.svg?raw";
import { STARTER_SPRITES } from "../../lib/sampleProject.js";
import { useMeter, type Meter } from "../../lib/booth/meter.js";
import type { Studio } from "../../lib/useStudio.js";
import { withLiveEyes } from "../Raka.js";

export interface HostDrawings {
  name: string;
  /** Null for the starter host, who is drawn live. */
  quiet: string | null;
  talking: string | null;
}

export function hostOf({ characters, demo }: Studio): HostDrawings {
  const host =
    characters.find((c) => c.role === "host" && Object.keys(c.sprite_urls).length > 0) ??
    characters.find((c) => Object.keys(c.sprite_urls).length > 0);
  const ids = host?.approved_sprite_ids_json as Record<string, string> | undefined;
  if (demo || !host || ids?.neutral === STARTER_SPRITES.neutral) {
    return { name: host?.name ?? "Raka", quiet: null, talking: null };
  }
  const { neutral: calm, explaining, ...others } = host.sprite_urls;
  const quiet = calm ?? explaining ?? Object.values(others)[0];
  return { name: host.name, quiet, talking: explaining ?? quiet };
}

const CLOSED = /<path (d="M362 544Q400 564 440 542"[^>]*)\/>/;
const OPEN =
  '<g class="booth-mouth"><path d="M352 530Q400 540 448 530Q440 586 400 586Q360 586 352 530Z" fill="#6B2A20"/><path d="M360 533Q400 542 440 533L437 545Q400 552 363 545Z" fill="#fff"/><path d="M374 575Q400 558 426 575Q414 586 400 586Q386 586 374 575Z" fill="#C8604F"/></g>';

/** The host of the project, who speaks with the voice that is heard. */
export const BoothHost: React.FC<{ host: HostDrawings; meter: Meter; on: boolean }> = ({
  host,
  meter,
  on,
}) => {
  const root = useRef<HTMLDivElement>(null);
  const smooth = useRef(0);
  const html = useMemo(
    () => ({
      __html: withLiveEyes(neutral).replace(CLOSED, `<path class="booth-lips" $1/>${OPEN}`),
    }),
    []
  );
  useMeter(
    meter,
    ({ level, voiced, dt }) => {
      const wanted = voiced ? level : 0;
      // Opens fast and closes a little slower, like a mouth.
      smooth.current +=
        (wanted - smooth.current) * Math.min(1, dt * (wanted > smooth.current ? 30 : 14));
      root.current?.style.setProperty("--voice", smooth.current.toFixed(3));
      if (root.current) root.current.dataset.talking = String(smooth.current > 0.12);
    },
    on
  );
  useEffect(() => {
    if (on) return;
    smooth.current = 0;
    root.current?.style.setProperty("--voice", "0");
    if (root.current) root.current.dataset.talking = "false";
  }, [on]);
  return (
    <div ref={root} className="booth-host" aria-hidden="true">
      {host.quiet ? (
        <>
          <img src={host.quiet} alt="" className="booth-quiet" />
          <img src={host.talking ?? host.quiet} alt="" className="booth-talking" />
        </>
      ) : (
        <div className="raka" dangerouslySetInnerHTML={html} />
      )}
    </div>
  );
};
