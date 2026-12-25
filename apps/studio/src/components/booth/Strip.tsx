import React, { useEffect, useRef, useState } from "react";
import { countWords, clockText } from "../../lib/chapters.js";
import { useMeter } from "../../lib/booth/meter.js";
import type { Part } from "../../lib/booth/parts.js";
import type { Booth } from "../../lib/booth/useBooth.js";
import { t } from "../../lib/i18n.js";

const MOST_BARS = 48;
/** Pixels for a bar and the gap after it. */
const BAR_ROOM = 6;
const EXPECTED_WORDS_A_SECOND = 2.5;

/** Bars around the middle of a box of 100 by 100. */
function drawn(bars: number[], width = 100): string {
  const step = width / bars.length;
  return bars
    .map((v, i) => {
      const half = 3 + v * 43;
      return `M${(i * step + step / 2).toFixed(2)} ${(50 - half).toFixed(1)}V${(50 + half).toFixed(1)}`;
    })
    .join("");
}

function thinned(bars: number[], count: number): number[] {
  if (bars.length <= count) return bars;
  const size = bars.length / count;
  return Array.from({ length: count }, (_, i) =>
    Math.max(
      ...bars.slice(
        Math.floor(i * size),
        Math.max(Math.floor(i * size) + 1, Math.floor((i + 1) * size))
      )
    )
  );
}

/** Grows while somebody speaks. */
const Growing: React.FC<{ booth: Booth; seconds: number; count: number }> = ({
  booth,
  seconds,
  count,
}) => {
  const path = useRef<SVGPathElement>(null);
  const heard = useRef<number[]>([]);
  const time = useRef(0);
  const loudest = useRef(0);
  useMeter(booth.meter, ({ level, dt }) => {
    time.current += dt;
    loudest.current = Math.max(loudest.current, level);
    const slot = seconds / count;
    if (time.current < slot) return;
    time.current -= slot;
    heard.current.push(loudest.current);
    loudest.current = 0;
    // Longer than expected: everything moves together to make room.
    const share = Math.min(1, heard.current.length / count);
    path.current?.setAttribute("d", drawn(thinned(heard.current, count), share * 100));
  });
  return <path ref={path} />;
};

/** The whole narration, one block for each part. Recorded parts show their sound. */
export const Strip: React.FC<{ booth: Booth; parts: Part[] }> = ({ booth, parts }) => {
  const { activity, checking, choose, current, meter, takes } = booth;
  const list = useRef<HTMLOListElement>(null);
  const head = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = list.current;
    const item = box?.children[current] as HTMLElement | undefined;
    if (box && item) {
      box.scrollTo({
        left: item.offsetLeft - (box.clientWidth - item.offsetWidth) / 2,
        behavior: "smooth",
      });
    }
  }, [current]);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const watch = new ResizeObserver(() => setWidth(box.clientWidth));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  const total = parts.reduce((sum, part) => sum + countWords(part.text), 0);
  const barsFor = (words: number) =>
    Math.max(5, Math.min(MOST_BARS, Math.floor(Math.max(34, (width * words) / total) / BAR_ROOM)));
  useMeter(
    meter,
    ({ played }) => {
      if (played !== null) head.current?.style.setProperty("left", `${played * 100}%`);
    },
    activity === "playing"
  );
  return (
    <ol ref={list} className="booth-strip" aria-label={t("Parts")}>
      {parts.map((part, i) => {
        const take = takes[part.id];
        const here = i === current;
        const live = here && activity === "recording";
        const words = countWords(part.text);
        const state = live
          ? t("recording")
          : checking.includes(part.id)
            ? t("being checked")
            : take
              ? clockText((take.to - take.from) * 1000)
              : t("not recorded");
        return (
          <li key={part.id} style={{ flexGrow: words }}>
            <button
              type="button"
              aria-current={here ? "step" : undefined}
              aria-label={t("Part {n}, {state}", { n: i + 1, state })}
              title={part.chapter ?? undefined}
              data-state={live ? "live" : take ? "done" : "open"}
              disabled={activity === "recording" && !here}
              onClick={(e) => {
                if (live) return;
                choose(i);
                // After a press with a pointer the space bar records again.
                if (e.detail > 0) e.currentTarget.closest<HTMLElement>("[role=dialog]")?.focus();
              }}
            >
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {live ? (
                  <Growing
                    booth={booth}
                    seconds={Math.max(3, words / EXPECTED_WORDS_A_SECOND)}
                    count={barsFor(words)}
                  />
                ) : take ? (
                  <path d={drawn(thinned(take.bars, barsFor(words)))} />
                ) : (
                  <path d="M2 50H98" className="booth-flat" />
                )}
              </svg>
              {here && activity === "playing" ? <i ref={head} className="booth-head" /> : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
};
