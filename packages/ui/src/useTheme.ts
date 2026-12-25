import { useCallback, useLayoutEffect, useState } from "react";
import { nowOnPage, revealFrom } from "./viewMotion.js";

export type ResolvedTheme = "light" | "dark";
/** Takes the press, because the new theme grows out of the pressed button. */
export type ToggleTheme = (press?: { currentTarget: Element }) => void;

const STORAGE_KEY = "motivebox_theme_pref";

function storedTheme(): ResolvedTheme {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Light unless the person switched. The choice is remembered on this device. */
export function useTheme(): { resolved: ResolvedTheme; toggle: ToggleTheme } {
  const [resolved, setResolved] = useState(storedTheme);

  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", resolved);
    try {
      window.localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // Private windows can refuse storage; the theme then lasts for this visit.
    }
  }, [resolved]);

  const toggle = useCallback<ToggleTheme>(
    (press) =>
      revealFrom(
        press?.currentTarget,
        nowOnPage(() => setResolved((theme) => (theme === "dark" ? "light" : "dark")))
      ),
    []
  );
  return { resolved, toggle };
}
