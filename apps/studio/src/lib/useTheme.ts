import { useCallback, useEffect, useState } from "react";

export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "motivebox_theme_pref";

function storedTheme(): ResolvedTheme {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Light unless the person switched. The choice is remembered on this device. */
export function useTheme(): { resolved: ResolvedTheme; toggle: () => void } {
  const [resolved, setResolved] = useState(storedTheme);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", resolved);
    try {
      window.localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // Private windows can refuse storage; the theme then lasts for this visit.
    }
  }, [resolved]);

  const toggle = useCallback(
    () => setResolved((theme) => (theme === "dark" ? "light" : "dark")),
    []
  );
  return { resolved, toggle };
}
