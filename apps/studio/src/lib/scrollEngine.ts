import Lenis from "lenis";

export const clamp = (v: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, v));

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

export const range = (v: number, a: number, b: number): number =>
  clamp((v - a) / Math.max(0.0001, b - a));

export const smoothstep = (t: number): number => t * t * (3 - 2 * t);

export const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

export function pinProgress(el: HTMLElement): {
  p: number;
  rect: DOMRect;
  vh: number;
} {
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight;
  return {
    p: clamp(-rect.top / Math.max(1, rect.height - vh)),
    rect,
    vh,
  };
}

type FrameCallback = (time: number) => void;

const subscribers = new Set<FrameCallback>();
let lenis: Lenis | null = null;

/**
 * Single requestAnimationFrame loop for the entire page (Scrolltide pattern).
 * Lenis advances first; each subscriber reads layout and writes styles directly
 * via DOM refs without triggering React re-renders mid-scroll.
 */
export function startScroll(): () => void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduced) {
    lenis = new Lenis({
      lerp: 0.09,
      smoothWheel: true,
      wheelMultiplier: 0.9,
    });
  }

  let raf = 0;
  const loop = (time: number) => {
    lenis?.raf(time);
    subscribers.forEach((fn) => fn(time));
    raf = window.requestAnimationFrame(loop);
  };
  raf = window.requestAnimationFrame(loop);

  return () => {
    window.cancelAnimationFrame(raf);
    lenis?.destroy();
    lenis = null;
  };
}

export function onFrame(fn: FrameCallback): () => void {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/**
 * Drives a pinned section only while it intersects the viewport and only when
 * its normalized progress [0..1] actually moved.
 */
export function drive(
  section: HTMLElement,
  render: (p: number, rect: DOMRect, vh: number) => void
): () => void {
  let last = -1;
  return onFrame(() => {
    const { p, rect, vh } = pinProgress(section);
    if (rect.bottom < 0 || rect.top > vh) return;
    if (Math.abs(p - last) < 0.0002) return;
    last = p;
    render(p, rect, vh);
  });
}

export function scrollToTarget(target: string | number): void {
  const resolved =
    typeof target === "number" ? target : document.querySelector<HTMLElement>(target);
  if (resolved == null) return;
  if (lenis) {
    lenis.scrollTo(resolved, { duration: 1.25 });
  } else if (typeof resolved === "number") {
    window.scrollTo({ top: resolved });
  } else {
    resolved.scrollIntoView({ behavior: "smooth" });
  }
}

/**
 * Observes [data-reveal] elements once, never replaying on scroll up,
 * with a 1.8s safety fallback so no element can remain hidden.
 */
export function watchReveals(root: ParentNode = document): () => void {
  const markAll = () => {
    root.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
      el.classList.add("is-in");
    });
  };

  if (
    !("IntersectionObserver" in window) ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    markAll();
    return () => {};
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" }
  );

  const observe = () => {
    root
      .querySelectorAll<HTMLElement>("[data-reveal]:not(.is-in)")
      .forEach((el) => io.observe(el));
  };
  observe();

  const fallbackTimer = window.setTimeout(markAll, 2000);
  return () => {
    window.clearTimeout(fallbackTimer);
    io.disconnect();
  };
}

/**
 * Scales a single-line closing wordmark to span its container cleanly at any width.
 */
export function fitText(el: HTMLElement): () => void {
  const parent = el.parentElement;
  if (!parent) return () => {};
  const PROBE = 100;

  const fit = () => {
    el.style.fontSize = `${PROBE}px`;
    const cs = window.getComputedStyle(parent);
    const available =
      parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const natural = el.offsetWidth;
    if (natural > 0 && available > 0) {
      el.style.fontSize = `${(PROBE * available) / natural}px`;
    }
  };

  fit();
  document.fonts?.ready.then(fit);
  const ro = new ResizeObserver(fit);
  ro.observe(parent);
  return () => ro.disconnect();
}
