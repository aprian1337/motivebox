import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMeter } from "../../lib/booth/meter.js";
import type { Part } from "../../lib/booth/parts.js";
import type { Booth } from "../../lib/booth/useBooth.js";
import { t, tx } from "../../lib/i18n.js";

/** Letters a second, with a little for each word: an even 150 words a minute. */
const USUAL_PACE = 17.5;
const weightOf = (word: string) => word.length + (/[.,;:!?…]$/.test(word) ? 3 : 2);

/**
 * The words to read. The marked word walks on while a voice is heard and waits in the pauses. It
 * goes by the sound alone, so the words of the creator are sent nowhere to follow them.
 */
export const Prompter: React.FC<{ booth: Booth; parts: Part[] }> = ({ booth, parts }) => {
  const { activity, current, meter, takes } = booth;
  const part = parts[current];
  const words = useMemo(() => part.text.split(" "), [part]);
  const ends = useMemo(() => {
    let sum = 0;
    return words.map((word) => (sum += weightOf(word)));
  }, [words]);
  const total = ends.at(-1) ?? 1;
  const [at, setAt] = useState(-1);
  const said = useRef(0);
  const line = useRef<HTMLParagraphElement>(null);

  // Learns how fast this person reads from what they have read before.
  const pace = useMemo(() => {
    let weight = 0;
    let seconds = 0;
    for (const { id, text } of parts) {
      const take = takes[id];
      if (!take) continue;
      weight += text.split(" ").reduce((sum, word) => sum + weightOf(word), 0);
      seconds += take.spokenSec + 0.24 * 4;
    }
    return seconds > 4
      ? Math.max(USUAL_PACE * 0.6, Math.min(USUAL_PACE * 1.7, weight / seconds))
      : USUAL_PACE;
  }, [parts, takes]);

  const moving = activity === "recording" || activity === "playing";
  useEffect(() => {
    said.current = 0;
    // Marked while it counts down, so the eyes are already there.
    setAt(activity === "still" ? -1 : 0);
  }, [activity, part]);

  useMeter(
    meter,
    ({ voiced, dt, played }) => {
      if (played !== null) said.current = played * total;
      else if (activity === "recording" && voiced) {
        said.current = Math.min(total - 0.01, said.current + dt * pace);
      } else return;
      const now = ends.findIndex((end) => end > said.current);
      setAt(now < 0 ? words.length - 1 : now);
    },
    moving
  );

  useEffect(() => {
    const word = line.current?.children[Math.max(0, at)];
    word?.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [at, part]);

  const jump = (index: number) => {
    const to = Math.max(0, Math.min(words.length - 1, index));
    said.current = to === 0 ? 0 : ends[to - 1];
    setAt(to);
  };
  const latest = useRef(jump);
  latest.current = jump;
  useEffect(() => {
    if (activity !== "recording") return;
    const onKey = (e: KeyboardEvent) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!by) return;
      e.preventDefault();
      latest.current(ends.findIndex((end) => end > said.current) + by);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activity, ends]);

  const following = parts[current + 1];
  return (
    <div className="booth-text" data-long={words.length > 20} data-moving={moving}>
      <p className="booth-where">
        {tx("Part {n} of {count}", { n: current + 1, count: parts.length })}
        {part.chapter ? <strong>{part.chapter}</strong> : null}
        {part.speaker ? <strong>{part.speaker}</strong> : null}
      </p>
      <p ref={line} className="booth-words">
        {words.map((word, i) => (
          <React.Fragment key={i}>
            <span
              data-state={i < at ? "said" : i === at ? "now" : undefined}
              onClick={activity === "recording" ? () => jump(i) : undefined}
            >
              {word}
            </span>{" "}
          </React.Fragment>
        ))}
      </p>
      {following ? (
        <p className="booth-after">
          <span className="sr-only">{t("After this:")} </span>
          {following.speaker && following.speaker !== part.speaker ? `${following.speaker}: ` : ""}
          {following.text}
        </p>
      ) : null}
    </div>
  );
};
