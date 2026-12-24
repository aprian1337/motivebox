import { useEffect, useState } from "react";

/** True while the element is on screen or within `marginPx` of it. */
export function useNearScreen(ref: React.RefObject<HTMLElement | null>, marginPx = 600): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver((entries) => setNear(entries.at(-1)!.isIntersecting), {
      rootMargin: `${marginPx}px`,
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, marginPx]);
  return near;
}
