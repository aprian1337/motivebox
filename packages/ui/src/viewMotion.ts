import { flushSync } from "react-dom";

let latest = 0;

/**
 * Changes the page inside a view transition, or at once where that is not possible or not wanted.
 * While it runs, `data-motion` on the page names the kind, so CSS can say what moves.
 */
export function changeView(
  kind: string,
  update: () => void | Promise<void>,
  /** Things that are on the page only for the transition. */
  props?: () => void
): ViewTransition | null {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still || !document.startViewTransition) {
    void update();
    return null;
  }
  const page = document.documentElement;
  const run = ++latest;
  page.dataset.motion = kind;
  const transition = document.startViewTransition(async () => {
    await update();
    props?.();
  });
  // A second press skips the first one, which must not end the second.
  const finish = () => {
    if (run === latest) delete page.dataset.motion;
  };
  transition.finished.then(finish, finish);
  // Skipped transitions reject here. The page has still changed.
  transition.ready.catch(() => undefined);
  return transition;
}

const DURATION = 760;
const FRAMES = 38;
/** How far the coloured box runs ahead of the new page, as a share of the time. */
const LEAD = 0.1;

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** The box of the logo as a path: rounded like the mark, a quarter turn on its way to 12 degrees. */
function box(x: number, y: number, half: number, progress: number): string {
  const angle = ((-78 + 90 * progress) * Math.PI) / 180;
  const cos = Math.cos(angle) * half;
  const sin = Math.sin(angle) * half;
  const at = (u: number, v: number) =>
    `${(x + u * cos - v * sin).toFixed(1)} ${(y + u * sin + v * cos).toFixed(1)}`;
  const r = 1 - 4 / 13;
  return (
    `M${at(-r, -1)}L${at(r, -1)}Q${at(1, -1)} ${at(1, -r)}L${at(1, r)}Q${at(1, 1)} ${at(r, 1)}` +
    `L${at(-r, 1)}Q${at(-1, 1)} ${at(-1, r)}L${at(-1, -r)}Q${at(-1, -1)} ${at(-r, -1)}Z`
  );
}

/**
 * The page changes inside the box of the logo, which grows out of the pressed button until it
 * covers the screen (DESIGN.md, section 6). The styles are in motion.css.
 */
export function revealFrom(origin: Element | undefined, update: () => void | Promise<void>): void {
  const from = origin?.getBoundingClientRect();
  const x = from ? from.left + from.width / 2 : window.innerWidth / 2;
  const y = from ? from.top + from.height / 2 : window.innerHeight / 2;
  // Far enough that the farthest corner is inside at any angle, rounded corners included.
  const reach =
    1.15 * Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));

  const edge = document.createElement("div");
  edge.className = "mb-reveal-edge";
  edge.setAttribute("aria-hidden", "true");
  const color = edge.appendChild(document.createElement("i"));

  const transition = changeView("reveal", update, () => document.body.append(edge));
  if (!transition) return;

  const times = Array.from({ length: FRAMES + 1 }, (_, i) => i / FRAMES);
  const shape = (t: number) => {
    const progress = ease(Math.min(1, Math.max(0, t)));
    return box(x, y, reach * progress, progress);
  };
  const inside = times.map((t) => shape((t - LEAD) / (1 - LEAD)));
  const ahead = times.map((t) => shape(t / (1 - LEAD)));
  const timing = { duration: DURATION, fill: "both" } as const;

  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: inside.map((path) => `path("${path}")`) },
        { ...timing, pseudoElement: "::view-transition-new(root)" }
      );
      color.animate(
        { clipPath: ahead.map((path, i) => `path(evenodd, "${path}${inside[i]}")`) },
        timing
      );
    })
    .catch(() => undefined);
  const clear = () => edge.remove();
  transition.finished.then(clear, clear);
}

/** For state of React that has to be on the page before the transition looks at it. */
export const nowOnPage = (change: () => void) => () => flushSync(change);
