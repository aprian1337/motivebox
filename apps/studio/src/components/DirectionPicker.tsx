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

interface Picking {
  /** Null lets Motivebox choose. */
  value: Choice;
  /** What Motivebox chose when nobody else did. */
  settled: Choice;
  disabled: boolean;
  onChange: (choice: Choice) => void;
}

const lineOf = (choice: Choice, { value, settled }: Pick<Picking, "value" | "settled">) => {
  if (choice) return DIRECTIONS[choice].line;
  return value === null && settled
    ? t("It chose {name} for this episode.", { name: DIRECTIONS[settled].name })
    : t("Picks what suits the brief, and not what your last episodes used.");
};

const Mix: React.FC = () => (
  <div className="mb-direction-mix">
    {DIRECTION_IDS.map((id) => (
      <img key={id} src={`/directions/${id}.webp`} alt="" loading="lazy" />
    ))}
  </div>
);

/** In which way an episode is told: the choice in one row, and all of them behind it. */
export const DirectionPicker: React.FC<Picking> = (props) => {
  const { value, settled } = props;
  const [open, setOpen] = useState(false);
  const shown = value ?? settled;
  return (
    <details className="mb-direction-choice" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="mb-direction-thumb" aria-hidden="true">
          {shown ? <img src={`/directions/${shown}.webp`} alt="" /> : <Mix />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="mb-label !mb-0">{t("Direction")}</span>
          <strong>{value ? DIRECTIONS[value].name : t("Let Motivebox choose")}</strong>
          <span>{lineOf(value, props)}</span>
        </span>
        <span className="mb-text-btn text-sm">{open ? t("Close") : t("Change")}</span>
      </summary>
      {open ? <AllDirections {...props} /> : null}
    </details>
  );
};

/** One narration shown in every way. */
const AllDirections: React.FC<Picking> = ({ value, settled, disabled, onChange }) => {
  const [looking, setLooking] = useState<Choice | undefined>(undefined);
  const open = looking === undefined ? value : looking;
  const shown = open ?? (looking === undefined ? settled : null);
  return (
    <fieldset className="mb-directions" disabled={disabled}>
      <legend className="sr-only">{t("Direction")}</legend>
      <div className="mb-direction-example">
        {shown ? (
          <Example key={shown} direction={shown} />
        ) : (
          <Mix />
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
              <span>{lineOf(choice, { value, settled })}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};
