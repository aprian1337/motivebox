import React, { useEffect, useRef, useState } from "react";
import type { Direction } from "@motivebox/contracts";
import { DIRECTIONS, DIRECTION_IDS } from "../lib/directions.js";
import { t } from "../lib/i18n.js";

type Choice = Direction | null;

const CHOICES: Choice[] = [null, ...DIRECTION_IDS];

/** Plays the example once, from the start, and rests on its last picture. */
const Example: React.FC<{ direction: Direction }> = ({ direction }) => {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      el.src = `/directions/${direction}.mp4`;
      void el.play().catch(() => undefined);
      observer.disconnect();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [direction]);
  return (
    <video
      ref={video}
      poster={`/directions/${direction}.webp`}
      muted
      playsInline
      preload="none"
      aria-hidden="true"
    />
  );
};

/** How the scenes of an episode are directed, with one narration shown in every way. */
export const DirectionPicker: React.FC<{
  /** Null lets Motivebox choose. */
  value: Choice;
  /** How the scenes that exist now were directed. */
  planned: Choice;
  disabled: boolean;
  onChange: (choice: Choice) => void;
}> = ({ value, planned, disabled, onChange }) => {
  const [looking, setLooking] = useState<Choice | undefined>(undefined);
  const open = looking === undefined ? value : looking;
  const shown = open ?? (looking === undefined ? planned : null);
  return (
    <fieldset className="mb-directions" disabled={disabled}>
      <legend className="mb-label">{t("Direction")}</legend>
      <div className="mb-direction-example">
        {shown ? (
          <Example key={shown} direction={shown} />
        ) : (
          <div className="mb-direction-mix">
            {DIRECTION_IDS.map((id) => (
              <img key={id} src={`/directions/${id}.webp`} alt="" loading="lazy" />
            ))}
          </div>
        )}
      </div>
      <div onPointerLeave={() => setLooking(undefined)}>
        {CHOICES.map((choice) => (
          <label
            key={choice ?? "auto"}
            className="mb-direction"
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setLooking(choice);
            }}
          >
            <input
              type="radio"
              name="direction"
              checked={value === choice}
              onChange={() => {
                setLooking(undefined);
                onChange(choice);
              }}
            />
            <span>
              <strong>{choice ? DIRECTIONS[choice].name : t("Let Motivebox choose")}</strong>
              <span>
                {choice
                  ? DIRECTIONS[choice].line
                  : value === null && planned
                    ? t("The scenes above are directed as {name}.", {
                        name: DIRECTIONS[planned].name,
                      })
                    : t("Picks what suits the script, and not what your last episodes used.")}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};
